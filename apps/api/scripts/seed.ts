// Idempotent demo data: `npm run db:seed`. Safe to run repeatedly (and against prod once).
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { loadConfig } from '../src/config'
import { createDb } from '../src/db/client'
import { users } from '../src/db/schema'
import { openAccount } from '../src/modules/accounts/service'
import { register, type AuthDeps } from '../src/modules/auth/service'
import { createDeposit } from '../src/modules/payments/service'
import { ensureSystemAccounts } from '../src/modules/ledger/service'

const DEMO_USERS = [
  {
    name: 'Demo User',
    email: 'demo@digitalbank.dev',
    password: 'demo-password-123',
    deposit: '250000',
  },
  {
    name: 'Alex Rivera',
    email: 'alex@digitalbank.dev',
    password: 'demo-password-123',
    deposit: '50000',
  },
]

const config = loadConfig({ ...process.env, JWT_SECRET: process.env.JWT_SECRET ?? 'x'.repeat(32) })
const { db, pool } = createDb(config.DATABASE_URL, { max: 2 })
const deps: AuthDeps = {
  db,
  signAccessToken: () => '',
  accessTokenTtlSeconds: 0,
  refreshTokenTtlDays: 1,
}

try {
  await ensureSystemAccounts(db)
  for (const demo of DEMO_USERS) {
    const [existing] = await db.select().from(users).where(eq(users.email, demo.email))
    if (existing) {
      console.log(`✓ ${demo.email} already exists`)
      continue
    }
    const { user } = await register(deps, demo)
    const [checking] = await db.query.accounts.findMany({
      where: (a, { eq }) => eq(a.userId, user.id),
    })
    await db.transaction((tx) => openAccount(tx, user.id, 'savings'))
    await createDeposit(
      db,
      user.id,
      { accountId: checking!.id, amount: demo.deposit },
      { key: randomUUID(), requestHash: 'seed' },
    )
    console.log(`✓ created ${demo.email} (checking ${checking!.number})`)
  }
  console.log('seed complete — log in with demo@digitalbank.dev / demo-password-123')
} finally {
  await pool.end()
}
