import { randomUUID } from 'node:crypto'
import type { Account, TokenPair } from '@bank/contracts'
import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect } from 'vitest'
import { buildApp } from '../src/app'
import { loadConfig } from '../src/config'
import { createDb, type Db } from '../src/db/client'
import { ensureSystemAccounts, reconcile } from '../src/modules/ledger/service'
import { TEST_DATABASE_URL } from './global-setup'

/** `describe` for tests needing Postgres; skipped when SKIP_DB_TESTS=1 (e.g. DB not running). */
export const describeDb = process.env.SKIP_DB_TESTS ? describe.skip : describe

export interface TestContext {
  app: FastifyInstance
  db: Db
}

/** Builds one app per test file and truncates all tables before each test. */
export function useTestApp(options: { authRateLimitMax?: number } = {}): TestContext {
  const ctx = {} as TestContext
  let close: () => Promise<void>

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: 'test-secret-that-is-long-enough-0123456789',
    })
    const { db, pool } = createDb(config.DATABASE_URL, { max: 20 })
    const app = await buildApp({ config, db, authRateLimitMax: options.authRateLimitMax ?? 10_000 })
    await app.ready()
    ctx.app = app
    ctx.db = db
    close = async () => {
      await app.close()
      await pool.end()
    }
  })

  beforeEach(async () => {
    await resetDb(ctx.db)
  })

  afterAll(async () => {
    await close?.()
  })

  return ctx
}

export async function resetDb(db: Db) {
  // TRUNCATE bypasses the append-only row triggers on purpose — test-only.
  await db.execute(sql`
    TRUNCATE users, refresh_tokens, accounts, ledger_transactions, ledger_entries,
             transfers, idempotency_keys, outbox_events, audit_log CASCADE
  `)
  await ensureSystemAccounts(db)
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

let userCounter = 0

/** Register a fresh user; returns tokens and their default checking account. */
export async function registerUser(
  app: FastifyInstance,
  overrides: { email?: string; password?: string } = {},
) {
  const email = overrides.email ?? `user${++userCounter}-${randomUUID().slice(0, 8)}@test.dev`
  const password = overrides.password ?? 'correct-horse-battery'
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { name: 'Test User', email, password },
  })
  expect(res.statusCode, res.body).toBe(201)
  const { user, tokens } = res.json() as { user: { id: string }; tokens: TokenPair }
  const accounts = await app.inject({
    method: 'GET',
    url: '/v1/accounts',
    headers: bearer(tokens.accessToken),
  })
  const [account] = (accounts.json() as { items: Account[] }).items
  return { email, password, userId: user.id, tokens, token: tokens.accessToken, account: account! }
}

export async function deposit(
  app: FastifyInstance,
  token: string,
  accountId: string,
  amount: string,
  key = randomUUID(),
) {
  return app.inject({
    method: 'POST',
    url: '/v1/deposits',
    headers: { ...bearer(token), 'idempotency-key': key },
    payload: { accountId, amount },
  })
}

export async function transfer(
  app: FastifyInstance,
  token: string,
  body: { fromAccountId: string; toAccountNumber: string; amount: string; description?: string },
  key = randomUUID(),
) {
  return app.inject({
    method: 'POST',
    url: '/v1/transfers',
    headers: { ...bearer(token), 'idempotency-key': key },
    payload: body,
  })
}

export async function balanceOf(
  app: FastifyInstance,
  token: string,
  accountId: string,
): Promise<bigint> {
  const res = await app.inject({
    method: 'GET',
    url: `/v1/accounts/${accountId}`,
    headers: bearer(token),
  })
  return BigInt((res.json() as Account).balance)
}

/** Every money-moving test ends with this: ledger sums to 0 and caches match entries. */
export async function expectLedgerBalanced(db: Db) {
  const { mismatches, globalSum } = await reconcile(db)
  expect(globalSum).toBe(0n)
  expect(mismatches).toEqual([])
}
