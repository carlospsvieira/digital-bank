import { buildApp } from './app'
import { loadConfig } from './config'
import { createDb } from './db/client'
import { startOutboxWorker } from './modules/outbox/worker'

const config = loadConfig()
const { db, pool } = createDb(config.DATABASE_URL)
const app = await buildApp({ config, db })

// Free hosting tiers have no background workers, so prod runs the poller in-process.
const stopWorker = config.WORKER_MODE === 'inline' ? startOutboxWorker(db, app.log) : undefined

async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down')
  await stopWorker?.()
  await app.close() // stop accepting requests, finish in-flight ones
  await pool.end()
  process.exit(0)
}
process.once('SIGTERM', () => void shutdown('SIGTERM'))
process.once('SIGINT', () => void shutdown('SIGINT'))

await app.listen({ port: config.PORT, host: config.HOST })
