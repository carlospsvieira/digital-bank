/**
 * The ledger is the ONLY module allowed to write ledger_transactions / ledger_entries
 * or change accounts.balance (enforced by src/architecture.test.ts).
 * See docs/system-design.md §5–7 and adr/0004-double-entry-ledger.md.
 */
import { asc, eq, inArray, sql } from 'drizzle-orm'
import type { DbOrTx, Tx } from '../../db/client'
import { accounts, ledgerEntries, ledgerTransactions } from '../../db/schema'
import { AppError } from '../../lib/errors'

export const EXTERNAL_FUNDING = 'external-funding'

export interface PostingLine {
  accountId: string
  /** Signed minor units: negative = debit (money out), positive = credit (money in). */
  amount: bigint
}

export interface PostTransactionInput {
  kind: 'deposit' | 'transfer'
  description: string
  lines: PostingLine[]
}

/** Pure validation of a posting — unit-testable without a database. */
export function assertBalanced(lines: PostingLine[]) {
  if (lines.length < 2) throw new Error('a ledger transaction needs at least two lines')
  if (lines.some((l) => l.amount === 0n)) throw new Error('ledger lines must be non-zero')
  const sum = lines.reduce((acc, l) => acc + l.amount, 0n)
  if (sum !== 0n) throw new Error(`ledger transaction is unbalanced (sum=${sum})`)
}

/** Net change per account (an account may appear on several lines). */
export function netByAccount(lines: PostingLine[]): Map<string, bigint> {
  const net = new Map<string, bigint>()
  for (const l of lines) net.set(l.accountId, (net.get(l.accountId) ?? 0n) + l.amount)
  return net
}

/**
 * Lock the given accounts FOR UPDATE in a deterministic order (sorted by id).
 * Every code path locks in the same order, so two concurrent transfers A→B and B→A
 * can't deadlock. Returns the locked rows keyed by id.
 */
export async function lockAccounts(tx: Tx, accountIds: string[]) {
  const ids = [...new Set(accountIds)].sort()
  const rows = await tx
    .select()
    .from(accounts)
    .where(inArray(accounts.id, ids))
    .orderBy(asc(accounts.id))
    .for('update')
  return new Map(rows.map((r) => [r.id, r]))
}

/**
 * Atomically post a balanced transaction: lock accounts, validate, write the journal
 * and entries, update cached balances. Must run inside the caller's DB transaction.
 */
export async function postTransaction(tx: Tx, input: PostTransactionInput) {
  assertBalanced(input.lines)
  const net = netByAccount(input.lines)
  const locked = await lockAccounts(tx, [...net.keys()])

  // Validate AFTER locking: balances can't change under us now.
  const currencies = new Set<string>()
  for (const [accountId, delta] of net) {
    const account = locked.get(accountId)
    if (!account) throw new AppError('not_found', 'Account not found')
    if (account.status !== 'active') throw new AppError('account_inactive')
    currencies.add(account.currency)
    if (account.type !== 'system' && account.balance + delta < 0n) {
      throw new AppError('insufficient_funds')
    }
  }
  if (currencies.size > 1) throw new AppError('currency_mismatch')

  const [transaction] = await tx
    .insert(ledgerTransactions)
    .values({ kind: input.kind, description: input.description })
    .returning()
  if (!transaction) throw new Error('failed to create ledger transaction')

  const entries = await tx
    .insert(ledgerEntries)
    .values(
      input.lines.map((l) => ({
        transactionId: transaction.id,
        accountId: l.accountId,
        amount: l.amount,
      })),
    )
    .returning()

  for (const [accountId, delta] of net) {
    await tx
      .update(accounts)
      .set({ balance: sql`${accounts.balance} + ${delta}` })
      .where(eq(accounts.id, accountId))
  }

  return { transaction, entries }
}

/** Look up a system account (e.g. the external funding source for deposits). */
export async function getSystemAccount(db: DbOrTx, code: string) {
  const [account] = await db.select().from(accounts).where(eq(accounts.systemCode, code))
  if (!account) throw new Error(`system account '${code}' is missing — run migrations`)
  return account
}

/** Idempotently create the system accounts (also created by migration 0001). */
export async function ensureSystemAccounts(db: DbOrTx) {
  await db
    .insert(accounts)
    .values({ number: '0000000001', type: 'system', currency: 'USD', systemCode: EXTERNAL_FUNDING })
    .onConflictDoNothing()
}

/**
 * Integrity check used by `npm run reconcile` and by tests:
 * cached balances must equal SUM(entries), and all entries must sum to zero.
 */
export async function reconcile(db: DbOrTx) {
  const mismatches = await db.execute<{
    id: string
    number: string
    cached: string
    actual: string
  }>(sql`
    SELECT a.id, a.number, a.balance::text AS cached, COALESCE(SUM(e.amount), 0)::text AS actual
    FROM accounts a
    LEFT JOIN ledger_entries e ON e.account_id = a.id
    GROUP BY a.id
    HAVING a.balance <> COALESCE(SUM(e.amount), 0)
  `)
  const total = await db.execute<{ total: string }>(
    sql`SELECT COALESCE(SUM(amount), 0)::text AS total FROM ledger_entries`,
  )
  return { mismatches: mismatches.rows, globalSum: BigInt(total.rows[0]?.total ?? '0') }
}
