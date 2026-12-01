#!/usr/bin/env node
// PreToolUse(Edit|Write|MultiEdit): block edits to files that must never be hand-edited.
import { block, git, readInput, rel } from './lib.mjs'

const input = await readInput()
const file = input.tool_input?.file_path
if (!file) process.exit(0)
const p = rel(file)

// 1. Applied migrations are immutable: anything under apps/api/drizzle already committed.
if (p.startsWith('apps/api/drizzle/') && git(['cat-file', '-e', `HEAD:${p}`]) !== null) {
  block(
    `BLOCKED: ${p} is a committed (applied) migration and must never be edited.\n` +
      'Change apps/api/src/db/schema.ts and run `npm run db:generate -- --name <change>` to create a NEW migration. ' +
      'See the db-migration skill.',
  )
}

// 2. Secrets.
const base = p.split('/').pop() ?? ''
if (base.startsWith('.env') && base !== '.env.example') {
  block(
    `BLOCKED: ${p} may contain secrets. Ask the user to edit it, or update the matching .env.example instead.`,
  )
}

// 3. Lockfiles are generated.
if (base === 'package-lock.json') {
  block(
    'BLOCKED: package-lock.json is generated. Change package.json and run `npm install` instead.',
  )
}

process.exit(0)
