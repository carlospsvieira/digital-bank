import {
  CreateDepositRequest,
  CreateTransferRequest,
  Deposit,
  IDEMPOTENCY_HEADER,
  Transfer,
  TransferIdParams,
} from '@bank/contracts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { userId } from '../../lib/auth'
import { hashRequest, requireIdempotencyKey } from '../../lib/idempotency'
import { createDeposit, createTransfer, getTransfer } from './service'

const idempotencyHeaders = z.object({ [IDEMPOTENCY_HEADER]: z.string().optional() }).loose()

function idemContext(request: FastifyRequest) {
  return {
    key: requireIdempotencyKey(request),
    requestHash: hashRequest(request.method, request.routeOptions.url ?? request.url, request.body),
    ip: request.ip,
  }
}

function send<T>(reply: FastifyReply, result: { status: number; body: T; replayed: boolean }) {
  if (result.replayed) reply.header('idempotent-replayed', 'true')
  return reply.status(result.status).send(result.body)
}

export async function paymentRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const common = { tags: ['payments'], security: [{ bearerAuth: [] }], headers: idempotencyHeaders }

  r.post(
    '/deposits',
    {
      onRequest: [app.authenticate],
      schema: { ...common, body: CreateDepositRequest, response: { 201: Deposit } },
    },
    async (request, reply) =>
      send(reply, await createDeposit(app.db, userId(request), request.body, idemContext(request))),
  )

  r.post(
    '/transfers',
    {
      onRequest: [app.authenticate],
      schema: { ...common, body: CreateTransferRequest, response: { 201: Transfer } },
    },
    async (request, reply) =>
      send(
        reply,
        await createTransfer(app.db, userId(request), request.body, idemContext(request)),
      ),
  )

  r.get(
    '/transfers/:id',
    {
      onRequest: [app.authenticate],
      schema: {
        tags: ['payments'],
        security: [{ bearerAuth: [] }],
        params: TransferIdParams,
        response: { 200: Transfer },
      },
    },
    async (request) => getTransfer(app.db, userId(request), request.params.id),
  )
}
