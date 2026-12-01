import {
  Account,
  AccountIdParams,
  OpenAccountRequest,
  TransactionsPage,
  TransactionsQuery,
  type Account as AccountDto,
} from '@bank/contracts'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { userId } from '../../lib/auth'
import {
  listAccounts,
  getOwnedAccount,
  listAccountTransactions,
  openAccountForUser,
  type AccountRow,
} from './service'

export function toAccountDto(a: AccountRow): AccountDto {
  return {
    id: a.id,
    number: a.number,
    type: a.type as AccountDto['type'],
    currency: a.currency as AccountDto['currency'],
    status: a.status,
    balance: a.balance.toString(),
    createdAt: a.createdAt.toISOString(),
  }
}

export async function accountRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const common = { tags: ['accounts'], security: [{ bearerAuth: [] }] }

  r.get(
    '/accounts',
    {
      onRequest: [app.authenticate],
      schema: { ...common, response: { 200: z.object({ items: z.array(Account) }) } },
    },
    async (request) => {
      const rows = await listAccounts(app.db, userId(request))
      return { items: rows.map(toAccountDto) }
    },
  )

  r.post(
    '/accounts',
    {
      onRequest: [app.authenticate],
      schema: { ...common, body: OpenAccountRequest, response: { 201: Account } },
    },
    async (request, reply) => {
      const account = await openAccountForUser(
        app.db,
        userId(request),
        request.body.type,
        request.ip,
      )
      return reply.status(201).send(toAccountDto(account))
    },
  )

  r.get(
    '/accounts/:id',
    {
      onRequest: [app.authenticate],
      schema: { ...common, params: AccountIdParams, response: { 200: Account } },
    },
    async (request) =>
      toAccountDto(await getOwnedAccount(app.db, userId(request), request.params.id)),
  )

  r.get(
    '/accounts/:id/transactions',
    {
      onRequest: [app.authenticate],
      schema: {
        ...common,
        params: AccountIdParams,
        querystring: TransactionsQuery,
        response: { 200: TransactionsPage },
      },
    },
    async (request) => {
      const page = await listAccountTransactions(
        app.db,
        userId(request),
        request.params.id,
        request.query,
      )
      return {
        nextCursor: page.nextCursor,
        items: page.items.map((t) => ({
          id: t.id,
          transactionId: t.transactionId,
          kind: t.kind,
          description: t.description,
          amount: t.amount.toString(),
          createdAt: t.createdAt.toISOString(),
        })),
      }
    },
  )
}
