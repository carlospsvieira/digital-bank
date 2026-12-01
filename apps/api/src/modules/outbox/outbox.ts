import { and, asc, eq, lte, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { idempotencyKeys, outboxEvents, refreshTokens } from '../../db/schema'

export type DomainEvent =
  | { type: 'user.registered'; payload: { userId: string } }
  | {
      type: 'deposit.completed'
      payload: { transactionId: string; accountId: string; amount: string }
    }
  | {
      type: 'transfer.completed'
      payload: { transferId: string; fromAccountId: string; toAccountId: string; amount: string }
    }

/** Record a domain event in the same transaction as the state change (transactional outbox). */
export async function enqueue(tx: Tx, event: DomainEvent) {
  await tx.insert(outboxEvents).values({ type: event.type, payload: event.payload })
}

export type EventHandler = (event: { id: string; type: string; payload: unknown }) => Promise<void>

export const MAX_ATTEMPTS = 10
const BATCH_SIZE = 50

/**
 * Claim and deliver one batch of due events. `FOR UPDATE SKIP LOCKED` lets several workers
 * run concurrently without delivering the same event twice at the same time.
 * Delivery is at-least-once: handlers must be idempotent (dedupe by event id).
 */
export async function processOutboxBatch(db: Db, handle: EventHandler): Promise<number> {
  return db.transaction(async (tx) => {
    const batch = await tx
      .select()
      .from(outboxEvents)
      .where(and(eq(outboxEvents.status, 'pending'), lte(outboxEvents.availableAt, sql`now()`)))
      .orderBy(asc(outboxEvents.createdAt))
      .limit(BATCH_SIZE)
      .for('update', { skipLocked: true })

    for (const event of batch) {
      try {
        await handle({ id: event.id, type: event.type, payload: event.payload })
        await tx
          .update(outboxEvents)
          .set({ status: 'processed', processedAt: sql`now()`, attempts: event.attempts + 1 })
          .where(eq(outboxEvents.id, event.id))
      } catch (err) {
        const attempts = event.attempts + 1
        await tx
          .update(outboxEvents)
          .set({
            attempts,
            lastError: err instanceof Error ? err.message : String(err),
            status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', // 'failed' = dead letter
            // exponential backoff: 2, 4, 8 … seconds
            availableAt: sql`now() + make_interval(secs => ${2 ** attempts})`,
          })
          .where(eq(outboxEvents.id, event.id))
      }
    }
    return batch.length
  })
}

/** Housekeeping: drop expired idempotency keys and refresh tokens. */
export async function cleanupExpired(db: Db) {
  await db.delete(idempotencyKeys).where(lte(idempotencyKeys.expiresAt, sql`now()`))
  await db.delete(refreshTokens).where(lte(refreshTokens.expiresAt, sql`now() - interval '1 day'`))
}
