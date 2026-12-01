import { z } from 'zod'
import { AccountNumber } from './accounts'
import { MinorUnits, PositiveAmount } from './money'

export const IDEMPOTENCY_HEADER = 'idempotency-key'

export const IdempotencyKey = z.string().min(8).max(255)

export const CreateDepositRequest = z.object({
  accountId: z.uuid(),
  amount: PositiveAmount,
})
export type CreateDepositRequest = z.infer<typeof CreateDepositRequest>

export const Deposit = z.object({
  transactionId: z.uuid(),
  accountId: z.uuid(),
  amount: MinorUnits,
  createdAt: z.iso.datetime(),
})
export type Deposit = z.infer<typeof Deposit>

export const CreateTransferRequest = z.object({
  fromAccountId: z.uuid(),
  toAccountNumber: AccountNumber,
  amount: PositiveAmount,
  description: z.string().trim().max(140).optional(),
})
export type CreateTransferRequest = z.infer<typeof CreateTransferRequest>

export const TransferStatus = z.enum(['completed'])

export const Transfer = z.object({
  id: z.uuid(),
  fromAccountId: z.uuid(),
  toAccountNumber: AccountNumber,
  amount: MinorUnits,
  status: TransferStatus,
  description: z.string(),
  transactionId: z.uuid(),
  createdAt: z.iso.datetime(),
})
export type Transfer = z.infer<typeof Transfer>

export const TransferIdParams = z.object({ id: z.uuid() })
