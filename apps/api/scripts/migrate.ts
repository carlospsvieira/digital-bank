import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { createDb } from '../src/db/client'

// Works from scripts/ (tsx) and from dist/ (bundled): both are one level below drizzle/.
const here = path.dirname(fileURLToPath(import.meta.url))
const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(here, '../drizzle')

export async function runMigrations(databaseUrl: string) {
  const { db, pool } = createDb(databaseUrl, { max: 1 })
  try {
    await migrate(db, { migrationsFolder })
  } finally {
    await pool.end()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required')
  await runMigrations(url)
  console.log(`migrations applied from ${migrationsFolder}`)
}
