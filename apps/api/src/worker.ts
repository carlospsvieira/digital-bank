import pino from 'pino'
import { loadConfig } from './config'
import { createDb } from './db/client'
import { startOutboxWorker } from './modules/outbox/worker'

// Standalone outbox worker (local dev / scaled deployments). See adr/0007-transactional-outbox.md.
const config = loadConfig()
const log = pino({ level: config.LOG_LEVEL, name: 'outbox-worker' })
const { db, pool } = createDb(config.DATABASE_URL, { max: 2 })
const stop = startOutboxWorker(db, log)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await stop()
    await pool.end()
    process.exit(0)
  })
}
