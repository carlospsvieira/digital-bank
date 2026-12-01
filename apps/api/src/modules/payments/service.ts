import type {
  CreateDepositRequest,
  CreateTransferRequest,
  Deposit,
  Transfer,
} from '@bank/contracts'
import { and, eq } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from '../../db/client'
import { accounts, transfers } from '../../db/schema'
import { AppError } from '../../lib/errors'
import { withIdempotency } from '../../lib/idempotency'
import { findCustomerAccountByNumber, getOwnedAccount } from '../accounts/service'
import { audit } from '../audit/audit'
import { EXTERNAL_FUNDING, getSystemAccount, postTransaction } from '../ledger/service'
import { enqueue } from '../outbox/outbox'

export interface IdempotencyContext {
  key: string
  requestHash: string
  ip?: string
}

/**
 * Simulated deposit: money enters from the external-funding system account.
 * Ledger: external-funding −amount, customer +amount.
 */
export function createDeposit(
  db: Db,
  userId: string,
  input: CreateDepositRequest,
  idem: IdempotencyContext,
) {
  return db.transaction((tx) =>
    withIdempotency<Deposit>(
      tx,
      { userId, key: idem.key, requestHash: idem.requestHash },
      async () => {
        const amount = BigInt(input.amount)
        const account = await getOwnedAccount(tx, userId, input.accountId)
        const funding = await getSystemAccount(tx, EXTERNAL_FUNDING)

        const { transaction } = await postTransaction(tx, {
          kind: 'deposit',
          description: 'Deposit',
          lines: [
            { accountId: funding.id, amount: -amount },
            { accountId: account.id, amount },
          ],
        })

        const body: Deposit = {
          transactionId: transaction.id,
          accountId: account.id,
          amount: amount.toString(),
          createdAt: transaction.createdAt.toISOString(),
        }
        await enqueue(tx, {
          type: 'deposit.completed',
          payload: { transactionId: transaction.id, accountId: account.id, amount: body.amount },
        })
        await audit(tx, {
          actorId: userId,
          action: 'deposit.created',
          entityType: 'ledger_transaction',
          entityId: transaction.id,
          metadata: { amount: body.amount },
          ip: idem.ip,
        })
        return { status: 201, body }
      },
    ),
  )
}

/**
 * Transfer between accounts (own or another customer's, by account number).
 * Ledger: source −amount, destination +amount — locked, checked and written atomically.
 */
export function createTransfer(
  db: Db,
  userId: string,
  input: CreateTransferRequest,
  idem: IdempotencyContext,
) {
  return db.transaction((tx) =>
    withIdempotency<Transfer>(
      tx,
      { userId, key: idem.key, requestHash: idem.requestHash },
      async () => {
        const amount = BigInt(input.amount)
        const from = await getOwnedAccount(tx, userId, input.fromAccountId)
        const to = await findCustomerAccountByNumber(tx, input.toAccountNumber)
        if (!to) throw new AppError('not_found', 'Destination account not found')
        if (to.id === from.id) throw new AppError('same_account')

        const description = input.description?.trim() || `Transfer to ${to.number}`
        // postTransaction locks both accounts (sorted by id) and checks the balance after locking.
        const { transaction } = await postTransaction(tx, {
          kind: 'transfer',
          description,
          lines: [
            { accountId: from.id, amount: -amount },
            { accountId: to.id, amount },
          ],
        })

        const [transfer] = await tx
          .insert(transfers)
          .values({
            fromAccountId: from.id,
            toAccountId: to.id,
            amount,
            status: 'completed',
            description,
            ledgerTransactionId: transaction.id,
            createdBy: userId,
          })
          .returning()
        if (!transfer) throw new Error('failed to record transfer')

        const body = toTransferDto(transfer, to.number)
        await enqueue(tx, {
          type: 'transfer.completed',
          payload: {
            transferId: transfer.id,
            fromAccountId: from.id,
            toAccountId: to.id,
            amount: body.amount,
          },
        })
        await audit(tx, {
          actorId: userId,
          action: 'transfer.created',
          entityType: 'transfer',
          entityId: transfer.id,
          metadata: { amount: body.amount, to: to.number },
          ip: idem.ip,
        })
        return { status: 201, body }
      },
    ),
  )
}

export async function getTransfer(db: Db, userId: string, transferId: string): Promise<Transfer> {
  const toAccount = alias(accounts, 'to_account')
  const [row] = await db
    .select({ transfer: transfers, toNumber: toAccount.number })
    .from(transfers)
    .innerJoin(toAccount, eq(toAccount.id, transfers.toAccountId))
    .where(and(eq(transfers.id, transferId), eq(transfers.createdBy, userId)))
  if (!row) throw new AppError('not_found', 'Transfer not found')
  return toTransferDto(row.transfer, row.toNumber)
}

function toTransferDto(t: typeof transfers.$inferSelect, toAccountNumber: string): Transfer {
  return {
    id: t.id,
    fromAccountId: t.fromAccountId,
    toAccountNumber,
    amount: t.amount.toString(),
    status: t.status,
    description: t.description,
    transactionId: t.ledgerTransactionId,
    createdAt: t.createdAt.toISOString(),
  }
}
