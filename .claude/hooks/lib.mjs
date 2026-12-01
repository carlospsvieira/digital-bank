// Shared helpers for Claude Code hooks.
// Contract: hooks receive a JSON payload on stdin. Exit code 0 = allow,
// exit code 2 = block; stderr is shown to Claude so it can self-correct.
import { execFileSync } from 'node:child_process'
import path from 'node:path'

export async function readInput() {
  let data = ''
  for await (const chunk of process.stdin) data += chunk
  try {
    return JSON.parse(data || '{}')
  } catch {
    return {}
  }
}

export const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd()

export function rel(file) {
  return path.relative(projectDir, path.resolve(projectDir, file)).split(path.sep).join('/')
}

export function block(reason) {
  process.stderr.write(`${reason}\n`)
  process.exit(2)
}

export function git(args) {
  try {
    return execFileSync('git', args, {
      cwd: projectDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}
