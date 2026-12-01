import type { FastifyBaseLogger } from 'fastify'
import type { Db } from '../../db/client'
import { cleanupExpired, processOutboxBatch, type EventHandler } from './outbox'

/**
 * Event delivery. Today "delivery" means a structured log line (stand-in for email/push/
 * analytics). A real consumer would call a provider using the event id as its idempotency key.
 */
export function createLogHandler(log: FastifyBaseLogger): EventHandler {
  return async (event) => {
    log.info(
      { eventId: event.id, eventType: event.type, payload: event.payload },
      'outbox event delivered',
    )
  }
}

export function startOutboxWorker(
  db: Db,
  log: FastifyBaseLogger,
  options: { intervalMs?: number; handler?: EventHandler } = {},
) {
  const intervalMs = options.intervalMs ?? 1000
  const handler = options.handler ?? createLogHandler(log)
  let stopped = false
  let ticks = 0
  let timer: NodeJS.Timeout | undefined

  const loop = async () => {
    if (stopped) return
    try {
      // Drain quickly while there is work, then wait.
      while (!stopped && (await processOutboxBatch(db, handler)) > 0) {
        /* keep draining */
      }
      if (++ticks % 600 === 0) await cleanupExpired(db)
    } catch (err) {
      log.error({ err }, 'outbox worker iteration failed')
    }
    if (!stopped) timer = setTimeout(loop, intervalMs)
  }

  log.info({ intervalMs }, 'outbox worker started')
  void loop()

  return async function stop() {
    stopped = true
    if (timer) clearTimeout(timer)
  }
}
