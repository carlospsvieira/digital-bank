import { randomInt } from 'node:crypto'
import type { AccountType } from '@bank/contracts'
import { and, desc, eq, sql } from 'drizzle-orm'
import type { Db, DbOrTx, Tx } from '../../db/client'
import { accounts, ledgerEntries, ledgerTransactions } from '../../db/schema'
import { AppError } from '../../lib/errors'
import { audit } from '../audit/audit'

export type AccountRow = typeof accounts.$inferSelect

const UNIQUE_VIOLATION = '23505'

function randomAccountNumber() {
  return String(randomInt(1_000_000_000, 10_000_000_000))
}

/** Open an account with a unique random 10-digit number (retries on the rare collision). */
export async function openAccount(
  tx: Tx,
  userId: string,
  type: AccountType,
  ip?: string,
): Promise<AccountRow> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      // Nested transaction = SAVEPOINT, so a unique violation doesn't abort the outer transaction.
      const account = await tx.transaction(async (sp) => {
        const [row] = await sp
          .insert(accounts)
          .values({ userId, type, number: randomAccountNumber() })
          .returning()
        return row!
      })
      await audit(tx, {
        actorId: userId,
        action: 'account.opened',
        entityType: 'account',
        entityId: account.id,
        metadata: { type },
        ip,
      })
      return account
    } catch (err) {
      if (
        (err as { cause?: { code?: string } }).cause?.code !== UNIQUE_VIOLATION &&
        (err as { code?: string }).code !== UNIQUE_VIOLATION
      )
        throw err
    }
  }
  throw new Error('could not allocate an account number')
}

export function openAccountForUser(db: Db, userId: string, type: AccountType, ip?: string) {
  return db.transaction((tx) => openAccount(tx, userId, type, ip))
}

export async function listAccounts(db: DbOrTx, userId: string) {
  return db.select().from(accounts).where(eq(accounts.userId, userId)).orderBy(accounts.createdAt)
}

/** Returns the caller's account or throws 404 — never reveals that someone else's account exists. */
export async function getOwnedAccount(db: DbOrTx, userId: string, accountId: string) {
  const [account] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
  if (!account) throw new AppError('not_found', 'Account not found')
  return account
}

export async function findCustomerAccountByNumber(db: DbOrTx, number: string) {
  const [account] = await db.select().from(accounts).where(eq(accounts.number, number))
  if (!account || account.type === 'system') return undefined
  return account
}

// --- statement / transaction history (keyset pagination) ---

interface Cursor {
  createdAt: string
  id: string
}

export const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString('base64url')

export function decodeCursor(raw: string): Cursor {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Cursor
    if (
      typeof c.createdAt !== 'string' ||
      typeof c.id !== 'string' ||
      Number.isNaN(Date.parse(c.createdAt))
    )
      throw new Error()
    return c
  } catch {
    throw new AppError('validation_error', 'Invalid cursor')
  }
}

/**
 * Keyset pagination on (created_at, id) DESC: stable under concurrent inserts and O(log n)
 * thanks to the (account_id, created_at, id) index — unlike OFFSET which rescans skipped rows.
 */
export async function listAccountTransactions(
  db: Db,
  userId: string,
  accountId: string,
  opts: { cursor?: string; limit: number },
) {
  await getOwnedAccount(db, userId, accountId)
  const cursor = opts.cursor ? decodeCursor(opts.cursor) : undefined

  const rows = await db
    .select({
      id: ledgerEntries.id,
      transactionId: ledgerEntries.transactionId,
      amount: ledgerEntries.amount,
      createdAt: ledgerEntries.createdAt,
      kind: ledgerTransactions.kind,
      description: ledgerTransactions.description,
    })
    .from(ledgerEntries)
    .innerJoin(ledgerTransactions, eq(ledgerTransactions.id, ledgerEntries.transactionId))
    .where(
      and(
        eq(ledgerEntries.accountId, accountId),
        cursor
          ? sql`(${ledgerEntries.createdAt}, ${ledgerEntries.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
    .limit(opts.limit + 1)

  const hasMore = rows.length > opts.limit
  const items = hasMore ? rows.slice(0, opts.limit) : rows
  const last = items.at(-1)
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
        : null,
  }
}
