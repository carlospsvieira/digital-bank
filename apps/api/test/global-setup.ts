import { runMigrations } from '../scripts/migrate'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://bank:bank@localhost:5432/bank_test'

/** Runs once per `vitest run`: bring the test database schema up to date. */
export default async function setup() {
  if (process.env.SKIP_DB_TESTS) return
  await runMigrations(TEST_DATABASE_URL)
}
