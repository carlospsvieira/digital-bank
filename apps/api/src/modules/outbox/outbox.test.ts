import { eq } from 'drizzle-orm'
import { expect, it } from 'vitest'
import { deposit, describeDb, registerUser, useTestApp } from '../../../test/helpers'
import { outboxEvents } from '../../db/schema'
import { MAX_ATTEMPTS, processOutboxBatch } from './outbox'

describeDb('transactional outbox', () => {
  const ctx = useTestApp()

  it('delivers committed events once and marks them processed', async () => {
    const { token, account } = await registerUser(ctx.app)
    await deposit(ctx.app, token, account.id, '500')

    const delivered: string[] = []
    const handler = async (e: { type: string }) => void delivered.push(e.type)
    expect(await processOutboxBatch(ctx.db, handler)).toBe(2)
    expect(delivered.sort()).toEqual(['deposit.completed', 'user.registered'])

    // Running again delivers nothing: everything is processed.
    expect(await processOutboxBatch(ctx.db, handler)).toBe(0)
    const rows = await ctx.db.select().from(outboxEvents)
    expect(rows.every((r) => r.status === 'processed' && r.processedAt)).toBe(true)
  })

  it('does not enqueue events for rolled-back work', async () => {
    const { token, account } = await registerUser(ctx.app)
    await processOutboxBatch(ctx.db, async () => {}) // drain user.registered
    const res = await deposit(ctx.app, token, account.id, '0') // invalid → nothing committed
    expect(res.statusCode).toBe(400)
    expect(
      await ctx.db.select().from(outboxEvents).where(eq(outboxEvents.status, 'pending')),
    ).toHaveLength(0)
  })

  it('retries failures with backoff and dead-letters after MAX_ATTEMPTS', async () => {
    await registerUser(ctx.app)
    const failing = async () => {
      throw new Error('provider down')
    }
    expect(await processOutboxBatch(ctx.db, failing)).toBe(1)
    let [event] = await ctx.db.select().from(outboxEvents)
    expect(event).toMatchObject({ status: 'pending', attempts: 1, lastError: 'provider down' })
    expect(event!.availableAt.getTime()).toBeGreaterThan(Date.now())

    // Not due yet → not picked up.
    expect(await processOutboxBatch(ctx.db, failing)).toBe(0)

    await ctx.db.update(outboxEvents).set({ attempts: MAX_ATTEMPTS - 1, availableAt: new Date(0) })
    await processOutboxBatch(ctx.db, failing)
    ;[event] = await ctx.db.select().from(outboxEvents)
    expect(event!.status).toBe('failed')
  })
})
