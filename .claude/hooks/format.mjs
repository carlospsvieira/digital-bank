#!/usr/bin/env node
// PostToolUse(Edit|Write|MultiEdit): format the edited file and surface lint errors immediately.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { projectDir, readInput, rel } from './lib.mjs'

const input = await readInput()
const file = input.tool_input?.file_path
if (!file || !existsSync(file)) process.exit(0)
const p = rel(file)
if (p.startsWith('..') || p.includes('node_modules/') || p.startsWith('apps/api/drizzle/'))
  process.exit(0)

const ext = path.extname(file)
const bin = (name) => path.join(projectDir, 'node_modules', '.bin', name)

if (['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.css', '.yml', '.yaml'].includes(ext)) {
  try {
    execFileSync(bin('prettier'), ['--write', '--log-level', 'warn', file], {
      cwd: projectDir,
      stdio: 'ignore',
    })
  } catch {
    /* unparsable file: tsc/eslint will report it */
  }
}

// Lint TS files with the workspace's own ESLint config.
if (['.ts', '.tsx'].includes(ext)) {
  let dir = path.dirname(file)
  while (dir.startsWith(projectDir) && !existsSync(path.join(dir, 'eslint.config.mjs')))
    dir = path.dirname(dir)
  if (existsSync(path.join(dir, 'eslint.config.mjs'))) {
    try {
      execFileSync(bin('eslint'), ['--fix', file], {
        cwd: dir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (err) {
      process.stderr.write(
        `ESLint found problems in ${p} — fix them:\n${err.stdout || err.message}`,
      )
      process.exit(2)
    }
  }
}
process.exit(0)
