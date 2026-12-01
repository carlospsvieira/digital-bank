import { LoginRequest, RefreshRequest, RegisterRequest, TokenPair, User } from '@bank/contracts'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { userId } from '../../lib/auth'
import { getUser, login, logout, refresh, register, type AuthDeps } from './service'

const toUserDto = (u: { id: string; email: string; name: string; createdAt: Date }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  createdAt: u.createdAt.toISOString(),
})

export async function authRoutes(app: FastifyInstance, opts: { rateLimitMax: number }) {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const deps: AuthDeps = {
    db: app.db,
    signAccessToken: (sub) => app.jwt.sign({ sub }),
    accessTokenTtlSeconds: app.config.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: app.config.REFRESH_TOKEN_TTL_DAYS,
  }
  // Brute-force protection on credential endpoints.
  const rateLimit = { max: opts.rateLimitMax, timeWindow: '1 minute' }

  r.post(
    '/auth/register',
    {
      config: { rateLimit },
      schema: {
        tags: ['auth'],
        body: RegisterRequest,
        response: { 201: z.object({ user: User, tokens: TokenPair }) },
      },
    },
    async (request, reply) => {
      const { user, tokens } = await register(deps, request.body, request.ip)
      return reply.status(201).send({ user: toUserDto(user), tokens })
    },
  )

  r.post(
    '/auth/login',
    {
      config: { rateLimit },
      schema: { tags: ['auth'], body: LoginRequest, response: { 200: TokenPair } },
    },
    async (request) => login(deps, request.body, request.ip),
  )

  r.post(
    '/auth/refresh',
    {
      config: { rateLimit },
      schema: { tags: ['auth'], body: RefreshRequest, response: { 200: TokenPair } },
    },
    async (request) => refresh(deps, request.body.refreshToken, request.ip),
  )

  r.post(
    '/auth/logout',
    { schema: { tags: ['auth'], body: RefreshRequest, response: { 204: z.null() } } },
    async (request, reply) => {
      await logout(deps, request.body.refreshToken)
      return reply.status(204).send(null)
    },
  )

  r.get(
    '/me',
    {
      onRequest: [app.authenticate],
      schema: { tags: ['auth'], security: [{ bearerAuth: [] }], response: { 200: User } },
    },
    async (request) => toUserDto(await getUser(app.db, userId(request))),
  )
}
