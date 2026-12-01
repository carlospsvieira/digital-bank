#!/usr/bin/env node
// Stop: before Claude finishes, typecheck + test every workspace changed since HEAD
// (plus dependents). On failure, exit 2 so Claude keeps working and fixes it.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git, projectDir, readInput } from './lib.mjs'

const MAX_BLOCKS = 3
const input = await readInput()

if (process.env.CLAUDE_SKIP_VERIFY === '1') process.exit(0)

// Only run when there are uncommitted code changes.
const changed = (git(['status', '--porcelain']) ?? '')
  .split('\n')
  .map((l) => l.slice(3))
  .filter((f) => /\.(ts|tsx|mjs|js|json|sql)$/.test(f) && !f.endsWith('package-lock.json'))
if (changed.length === 0) process.exit(0)

// Avoid infinite loops: give up blocking after MAX_BLOCKS attempts in one session.
const stateDir = path.join(os.tmpdir(), 'claude-verify')
mkdirSync(stateDir, { recursive: true })
const stateFile = path.join(stateDir, `${input.session_id ?? 'default'}.json`)
const attempts = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')).attempts : 0

// API integration tests need Postgres; skip API tests (typecheck only) if it is down.
let dbUp = false
try {
  execFileSync('docker', ['compose', 'exec', '-T', 'db', 'pg_isready', '-U', 'bank'], {
    cwd: projectDir,
    stdio: 'ignore',
    timeout: 5000,
  })
  dbUp = true
} catch {}

const args = [
  'turbo',
  'run',
  'typecheck',
  'test',
  '--filter=...[HEAD]',
  '--output-logs=errors-only',
]
const res = spawnSync('npx', args, {
  cwd: projectDir,
  encoding: 'utf8',
  env: { ...process.env, SKIP_DB_TESTS: dbUp ? '' : '1', FORCE_COLOR: '0' },
  timeout: 280_000,
})

if (res.status === 0) {
  writeFileSync(stateFile, JSON.stringify({ attempts: 0 }))
  process.exit(0)
}

if (attempts >= MAX_BLOCKS) {
  writeFileSync(stateFile, JSON.stringify({ attempts: 0 }))
  process.stderr.write(
    'verify: checks still failing after several attempts; letting you stop. Tell the user what is broken.\n',
  )
  process.exit(0)
}
writeFileSync(stateFile, JSON.stringify({ attempts: attempts + 1 }))
const out = `${res.stdout}\n${res.stderr}`.split('\n').slice(-80).join('\n')
process.stderr.write(
  `Typecheck/tests are failing for changed workspaces (npx ${args.join(' ')}). ` +
    `Fix them before finishing${dbUp ? '' : ' (Postgres is down, so DB tests were skipped)'}:\n${out}\n`,
)
process.exit(2)
