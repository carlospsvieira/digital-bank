import type { ErrorCode, Problem } from '@bank/contracts'
import type { FastifyError, FastifyInstance } from 'fastify'
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'

const STATUS: Record<ErrorCode, number> = {
  validation_error: 400,
  unauthorized: 401,
  invalid_credentials: 401,
  email_taken: 409,
  not_found: 404,
  insufficient_funds: 422,
  same_account: 422,
  account_inactive: 422,
  currency_mismatch: 422,
  idempotency_key_required: 400,
  idempotency_key_reused: 422,
  rate_limited: 429,
  internal_error: 500,
}

const TITLES: Record<ErrorCode, string> = {
  validation_error: 'Request validation failed',
  unauthorized: 'Authentication required',
  invalid_credentials: 'Invalid email or password',
  email_taken: 'Email already registered',
  not_found: 'Resource not found',
  insufficient_funds: 'Insufficient funds',
  same_account: 'Source and destination accounts are the same',
  account_inactive: 'Account is not active',
  currency_mismatch: 'Currency mismatch',
  idempotency_key_required: 'Idempotency-Key header is required',
  idempotency_key_reused: 'Idempotency-Key was already used with a different request',
  rate_limited: 'Too many requests',
  internal_error: 'Internal server error',
}

/** Expected, client-facing error. Throw it from services; the error handler renders problem+json. */
export class AppError extends Error {
  readonly status: number
  constructor(
    readonly code: ErrorCode,
    readonly detail?: string,
  ) {
    super(detail ?? TITLES[code])
    this.name = 'AppError'
    this.status = STATUS[code]
  }
}

export function problem(code: ErrorCode, detail?: string, errors?: Problem['errors']): Problem {
  return {
    type: `https://digital-bank.dev/problems/${code.replaceAll('_', '-')}`,
    title: TITLES[code],
    status: STATUS[code],
    code,
    ...(detail ? { detail } : {}),
    ...(errors ? { errors } : {}),
  }
}

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError, request, reply) => {
    let body: Problem

    if (err instanceof AppError) {
      body = problem(err.code, err.detail)
    } else if (hasZodFastifySchemaValidationErrors(err)) {
      const errors = err.validation.map((v) => ({
        path: [err.validationContext, v.instancePath.replace(/^\//, '').replaceAll('/', '.')]
          .filter(Boolean)
          .join('.'),
        message: v.message ?? 'invalid',
      }))
      body = problem('validation_error', undefined, errors)
    } else if (err.statusCode === 429) {
      body = problem('rate_limited', err.message)
    } else if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      // Malformed JSON, unsupported media type, etc.
      body = { ...problem('validation_error', err.message), status: err.statusCode }
    } else {
      request.log.error({ err }, 'unhandled error')
      body = problem('internal_error') // never leak internals
    }

    return reply.status(body.status).type('application/problem+json').send(body)
  })

  app.setNotFoundHandler((request, reply) => {
    reply
      .status(404)
      .type('application/problem+json')
      .send(problem('not_found', `${request.method} ${request.url}`))
  })
}
