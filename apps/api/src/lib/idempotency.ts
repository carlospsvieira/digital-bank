import { createHash } from 'node:crypto'
import { IDEMPOTENCY_HEADER, IdempotencyKey } from '@bank/contracts'
import { and, eq, sql } from 'drizzle-orm'
import type { FastifyRequest } from 'fastify'
import type { Tx } from '../db/client'
import { idempotencyKeys } from '../db/schema'
import { AppError } from './errors'

const TTL_HOURS = 24

export interface IdempotentResult<T> {
  status: number
  body: T
  replayed: boolean
}

/** Deterministic JSON: object keys sorted, so `{a,b}` and `{b,a}` hash the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function hashRequest(method: string, path: string, body: unknown): string {
  return createHash('sha256')
    .update(`${method} ${path}\n${canonical(body)}`)
    .digest('hex')
}

/** Read and validate the Idempotency-Key header. */
export function requireIdempotencyKey(request: FastifyRequest): string {
  const raw = request.headers[IDEMPOTENCY_HEADER]
  const parsed = IdempotencyKey.safeParse(Array.isArray(raw) ? raw[0] : raw)
  if (!parsed.success) throw new AppError('idempotency_key_required')
  return parsed.data
}

/**
 * Run `work` at most once per (user, key). MUST be called inside the same DB transaction
 * as the work itself, so the key and the effect commit (or roll back) together.
 *
 * - New key → run work, store the response, return it.
 * - Same key + same request → return the stored response (no side effects).
 * - Same key + different request → 422 idempotency_key_reused.
 * - Concurrent duplicate → the INSERT blocks on the unique key until the first transaction
 *   commits, then falls through to the replay path.
 * Errors thrown by `work` roll back the key too, so a failed request can be retried.
 */
export async function withIdempotency<T>(
  tx: Tx,
  params: { userId: string; key: string; requestHash: string },
  work: () => Promise<{ status: number; body: T }>,
): Promise<IdempotentResult<T>> {
  const inserted = await tx
    .insert(idempotencyKeys)
    .values({
      userId: params.userId,
      key: params.key,
      requestHash: params.requestHash,
      expiresAt: sql`now() + interval '${sql.raw(String(TTL_HOURS))} hours'`,
    })
    .onConflictDoNothing()
    .returning({ key: idempotencyKeys.key })

  if (inserted.length === 0) {
    const [existing] = await tx
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, params.userId), eq(idempotencyKeys.key, params.key)))
    if (!existing || existing.requestHash !== params.requestHash) {
      throw new AppError('idempotency_key_reused')
    }
    if (existing.responseStatus == null) throw new Error('idempotency record without response')
    return { status: existing.responseStatus, body: existing.responseBody as T, replayed: true }
  }

  const result = await work()
  await tx
    .update(idempotencyKeys)
    .set({ responseStatus: result.status, responseBody: result.body as object })
    .where(and(eq(idempotencyKeys.userId, params.userId), eq(idempotencyKeys.key, params.key)))
  return { ...result, replayed: false }
}
