import fastifyJwt from '@fastify/jwt'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { AppError } from './errors'

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string }
    user: { sub: string }
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    /** onRequest hook for protected routes. */
    authenticate: (request: FastifyRequest) => Promise<void>
  }
}

export const authPlugin = fp(
  async (app: FastifyInstance, opts: { secret: string; accessTokenTtlSeconds: number }) => {
    await app.register(fastifyJwt, {
      secret: opts.secret,
      sign: { algorithm: 'HS256', expiresIn: opts.accessTokenTtlSeconds },
      verify: { algorithms: ['HS256'] }, // pin the algorithm
    })

    app.decorate('authenticate', async (request: FastifyRequest) => {
      try {
        await request.jwtVerify()
      } catch {
        throw new AppError('unauthorized')
      }
    })
  },
  { name: 'auth' },
)

/** The authenticated user's id. Only call from routes with `onRequest: [app.authenticate]`. */
export const userId = (request: FastifyRequest) => request.user.sub
