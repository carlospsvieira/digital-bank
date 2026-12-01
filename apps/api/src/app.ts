import { randomUUID } from 'node:crypto'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import Fastify, { type FastifyServerOptions } from 'fastify'
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import type { Config } from './config'
import type { Db } from './db/client'
import { authPlugin } from './lib/auth'
import { registerErrorHandler } from './lib/errors'
import { accountRoutes } from './modules/accounts/routes'
import { authRoutes } from './modules/auth/routes'
import { healthRoutes } from './modules/health/routes'
import { paymentRoutes } from './modules/payments/routes'

declare module 'fastify' {
  interface FastifyInstance {
    db: Db
    config: Config
  }
}

export interface BuildAppOptions {
  config: Config
  db: Db
  /** Max requests/minute per IP on auth endpoints. */
  authRateLimitMax?: number
}

export function loggerOptions(config: Config): FastifyServerOptions['logger'] {
  return {
    level: config.LOG_LEVEL,
    // Never log credentials or tokens.
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        '*.password',
        '*.refreshToken',
        '*.accessToken',
      ],
      censor: '[redacted]',
    },
    ...(config.NODE_ENV === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        }
      : {}),
  }
}

export async function buildApp({ config, db, authRateLimitMax = 10 }: BuildAppOptions) {
  const app = Fastify({
    logger: loggerOptions(config),
    // Correlate logs across web → api: reuse the BFF's request id when present.
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
    trustProxy: true,
  })

  app.decorate('db', db)
  app.decorate('config', config)
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  registerErrorHandler(app)

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id)
  })

  // JSON API: CSP is irrelevant for responses; the Swagger UI page needs inline assets.
  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(rateLimit, { global: false })
  await app.register(authPlugin, {
    secret: config.JWT_SECRET,
    accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
  })

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Digital Bank API',
        version: '1.0.0',
        description: 'Fictional bank. Money amounts are integer strings in minor units (cents).',
      },
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      },
    },
    transform: jsonSchemaTransform,
  })
  await app.register(swaggerUi, { routePrefix: '/docs' })

  await app.register(healthRoutes)
  await app.register(
    async (v1) => {
      await v1.register(authRoutes, { rateLimitMax: authRateLimitMax })
      await v1.register(accountRoutes)
      await v1.register(paymentRoutes)
    },
    { prefix: '/v1' },
  )

  return app
}
