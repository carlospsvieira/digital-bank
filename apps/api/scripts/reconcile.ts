// Ledger integrity check: `npm run reconcile`. Exits 1 if anything is off.
import { createDb } from '../src/db/client'
import { reconcile } from '../src/modules/ledger/service'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is required')
const { db, pool } = createDb(url, { max: 1 })

try {
  const { mismatches, globalSum } = await reconcile(db)
  console.log(`global ledger sum: ${globalSum} (expected 0)`)
  console.log(`accounts with cached balance != SUM(entries): ${mismatches.length}`)
  for (const m of mismatches) console.log(`  ${m.number}: cached=${m.cached} actual=${m.actual}`)
  process.exitCode = globalSum === 0n && mismatches.length === 0 ? 0 : 1
} finally {
  await pool.end()
}
