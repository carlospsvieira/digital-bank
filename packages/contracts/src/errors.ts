import { z } from 'zod'

/** Stable, machine-readable error codes returned in `Problem.code`. */
export const ErrorCode = z.enum([
  'validation_error',
  'unauthorized',
  'invalid_credentials',
  'email_taken',
  'not_found',
  'insufficient_funds',
  'same_account',
  'account_inactive',
  'currency_mismatch',
  'idempotency_key_required',
  'idempotency_key_reused',
  'rate_limited',
  'internal_error',
])
export type ErrorCode = z.infer<typeof ErrorCode>

/** RFC 7807 problem details. */
export const Problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: ErrorCode,
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
})
export type Problem = z.infer<typeof Problem>
