// Tests for the Claude Code hook scripts: `npm run test:hooks`
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

function run(script, toolInput) {
  const res = spawnSync('node', [path.join(here, script)], {
    input: JSON.stringify({ tool_input: toolInput }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: 'utf8',
  })
  return { code: res.status, stderr: res.stderr }
}

const bash = (command) => run('guard-bash.mjs', { command })
const edit = (file) => run('protect-files.mjs', { file_path: path.join(root, file) })

test('guard-bash blocks dangerous commands', () => {
  for (const cmd of [
    'git push --force origin feat/x',
    'git push -f',
    'git commit --no-verify -m x',
    'git reset --hard HEAD~1',
    'npx drizzle-kit push',
    'psql -c "DROP DATABASE bank"',
    'rm -rf /',
    'rm -rf ~',
    'cat apps/api/.env',
  ]) {
    assert.equal(bash(cmd).code, 2, `expected block: ${cmd}`)
  }
})

test('guard-bash allows normal commands', () => {
  for (const cmd of [
    'git status',
    'npm run test',
    'rm -rf apps/api/dist',
    'git push -u origin feat/x',
    'cat .env.example',
    'cat > .env.example <<EOF\nX=1\nEOF\ncp .env.example .env',
    'cat README.md\nls .env',
  ]) {
    assert.equal(bash(cmd).code, 0, `expected allow: ${cmd}`)
  }
})

test('guard-bash ignores heredoc bodies (file contents are data, not commands)', () => {
  const writeDoc = "cat > doc.md <<'EOF'\nNever run drizzle-kit push.\nEOF\necho done"
  assert.equal(bash(writeDoc).code, 0)
  const realAfterHeredoc = 'cat > a.md <<EOF\nhi\nEOF\nnpx drizzle-kit push'
  assert.equal(bash(realAfterHeredoc).code, 2)
})

test('protect-files blocks secrets and lockfiles', () => {
  assert.equal(edit('.env').code, 2)
  assert.equal(edit('apps/api/.env.local').code, 2)
  assert.equal(edit('package-lock.json').code, 2)
})

test('protect-files allows normal files and .env.example', () => {
  assert.equal(edit('apps/api/.env.example').code, 0)
  assert.equal(edit('apps/api/src/app.ts').code, 0)
  // An uncommitted (new) migration may still be edited, e.g. to add custom SQL.
  assert.equal(edit('apps/api/drizzle/9999_not_committed.sql').code, 0)
})
