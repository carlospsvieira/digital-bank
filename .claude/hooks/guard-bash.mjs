#!/usr/bin/env node
// PreToolUse(Bash): block destructive or policy-violating shell commands.
import { block, git, readInput } from './lib.mjs'

const input = await readInput()
const raw = String(input.tool_input?.command ?? '')

// Heredoc bodies are data (file contents, docs), not commands — don't match inside them.
// e.g. `cat > doc.md <<'EOF' … never use drizzle-kit push … EOF` must be allowed.
function stripHeredocs(text) {
  const lines = text.split('\n')
  const out = []
  let terminator = null
  for (const line of lines) {
    if (terminator) {
      if (line.trim() === terminator) terminator = null
      continue
    }
    out.push(line)
    const m = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(line)
    if (m) terminator = m[2]
  }
  return out.join('\n')
}
const cmd = stripHeredocs(raw)

const rules = [
  [
    /\bgit\s+push\b[^|;&\n]*(\s--force\b|\s-f\b|\s--force-with-lease\b)/,
    'Force-pushing rewrites shared history. Ask the user to do it if really needed.',
  ],
  [
    /\bgit\s+[^|;&\n]*--no-verify\b/,
    'Skipping git hooks (--no-verify) is not allowed. Fix the failing check instead.',
  ],
  [
    /\bgit\s+reset\s+--hard\b/,
    '`git reset --hard` discards work. Ask the user first, or use `git stash`.',
  ],
  [
    /\bdrizzle-kit\s+push\b|\bdb:push\b/,
    '`drizzle-kit push` bypasses migrations. Use `npm run db:generate` + `npm run db:migrate`.',
  ],
  [
    /\b(DROP\s+(DATABASE|SCHEMA)|TRUNCATE\s+TABLE?\s+ledger)/i,
    'Destructive SQL against the database is not allowed from the agent.',
  ],
  [
    /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+(\/|~|\$HOME|\.\s*$|\*)(\s|$)/,
    'Refusing a recursive delete of a root/home/whole-project path.',
  ],
  [
    /\b(cat|less|head|tail|more)\s+(?!>)[^|;&\n>]*\.env(\s|$)/,
    'Reading .env files would expose secrets in the transcript. Use .env.example.',
  ],
]

for (const [re, reason] of rules) {
  if (re.test(cmd)) block(`BLOCKED by .claude/hooks/guard-bash.mjs: ${reason}\nCommand: ${cmd}`)
}

// Never commit directly to main.
if (/\bgit\s+commit\b/.test(cmd)) {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'])
  if (branch === 'main' || branch === 'master') {
    block(
      `BLOCKED: you are on '${branch}'. Create a feature branch first: git switch -c feat/<name>`,
    )
  }
}

process.exit(0)
