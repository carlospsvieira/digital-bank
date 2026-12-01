import { z } from 'zod'
import { Currency, MinorUnits } from './money'

export const AccountType = z.enum(['checking', 'savings'])
export type AccountType = z.infer<typeof AccountType>

export const AccountStatus = z.enum(['active', 'closed'])

/** 10-digit account number. */
export const AccountNumber = z.string().regex(/^\d{10}$/, 'must be a 10-digit account number')

export const Account = z.object({
  id: z.uuid(),
  number: AccountNumber,
  type: AccountType,
  currency: Currency,
  status: AccountStatus,
  balance: MinorUnits,
  createdAt: z.iso.datetime(),
})
export type Account = z.infer<typeof Account>

export const OpenAccountRequest = z.object({
  type: AccountType,
})
export type OpenAccountRequest = z.infer<typeof OpenAccountRequest>

export const AccountIdParams = z.object({ id: z.uuid() })

export const TransactionKind = z.enum(['deposit', 'transfer'])

/** One line of an account statement (a ledger entry seen from this account). */
export const AccountTransaction = z.object({
  id: z.uuid(),
  transactionId: z.uuid(),
  kind: TransactionKind,
  description: z.string(),
  /** Signed: negative = money out. */
  amount: MinorUnits,
  createdAt: z.iso.datetime(),
})
export type AccountTransaction = z.infer<typeof AccountTransaction>

export const TransactionsQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})
export type TransactionsQuery = z.infer<typeof TransactionsQuery>

export const TransactionsPage = z.object({
  items: z.array(AccountTransaction),
  nextCursor: z.string().nullable(),
})
export type TransactionsPage = z.infer<typeof TransactionsPage>
