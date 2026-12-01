/**
 * Architecture fitness function: only modules/ledger may write ledger tables or balances.
 * Cheap, fast, and catches violations by humans and AI agents alike.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const srcDir = path.dirname(fileURLToPath(import.meta.url))
const ledgerDir = path.join(srcDir, 'modules', 'ledger')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return full.endsWith('.ts') && !full.endsWith('.test.ts') ? [full] : []
  })
}

const FORBIDDEN = [
  { pattern: /\.insert\(\s*ledgerEntries\s*\)/, what: 'insert into ledger_entries' },
  { pattern: /\.insert\(\s*ledgerTransactions\s*\)/, what: 'insert into ledger_transactions' },
  {
    pattern: /\.update\(\s*accounts\s*\)[\s\S]{0,200}?balance/,
    what: 'update of accounts.balance',
  },
  { pattern: /INSERT\s+INTO\s+ledger_/i, what: 'raw SQL insert into ledger tables' },
  { pattern: /UPDATE\s+accounts\s+SET\s+balance/i, what: 'raw SQL balance update' },
]

describe('architecture: ledger boundary', () => {
  const outsideLedger = sourceFiles(srcDir).filter((f) => !f.startsWith(ledgerDir))

  it('scans a meaningful number of files', () => {
    expect(outsideLedger.length).toBeGreaterThan(10)
  })

  it.each(FORBIDDEN)('no module outside modules/ledger does: $what', ({ pattern }) => {
    const offenders = outsideLedger.filter((f) => pattern.test(readFileSync(f, 'utf8')))
    expect(offenders.map((f) => path.relative(srcDir, f))).toEqual([])
  })
})
