# AI-Assisted Development Workflow

This project was built with an AI coding agent ([Claude Code](https://docs.claude.com/en/docs/claude-code/overview)) working *inside guardrails that are part of the repository*. This document explains those guardrails, why each exists, and what they caught while the project was being built.

> **Principle:** advice goes in `CLAUDE.md`, repeatable procedures go in **skills**, narrow expert reviews go in **subagents**, and anything that must *always* happen goes in **hooks** (deterministic code the model can't skip). CI is the final gate for humans and agents alike.

See also [ADR-0008](../adr/0008-ai-assisted-development.md).

---

## 1. The pieces

```mermaid
flowchart TB
    subgraph Context["Context — what the agent knows"]
      R[CLAUDE.md<br/>project map, commands,<br/>non-negotiable rules]
      A[apps/api/CLAUDE.md<br/>ledger + layering rules]
      W[apps/web/CLAUDE.md<br/>BFF rules + Next 16 warning]
    end
    subgraph Procedures["Procedures — how to do recurring work"]
      S1[/new-endpoint/]
      S2[/db-migration/]
      S3[/write-adr/]
      S4[/money-movement-checklist/]
    end
    subgraph Reviewers["Reviewers — second opinions"]
      G1[security-reviewer]
      G2[ledger-auditor]
    end
    subgraph Guardrails["Guardrails — always enforced (hooks)"]
      H1[PreToolUse: protect-files]
      H2[PreToolUse: guard-bash]
      H3[PostToolUse: format + lint]
      H4[Stop: typecheck + tests]
    end
    Context --> Agent((Claude Code))
    Procedures --> Agent
    Agent --> Reviewers
    Agent --> Guardrails
    Guardrails --> CI[GitHub Actions CI<br/>+ optional Claude PR review]
```

### CLAUDE.md hierarchy (context)

| File | Loaded when | Contains |
|---|---|---|
| [`CLAUDE.md`](../CLAUDE.md) | always | Monorepo map, commands, 9 non-negotiable rules (bigint money, ledger-only writes, idempotency, BFF, contract-first, migrations, tests, ADRs, secrets) |
| [`apps/api/CLAUDE.md`](../apps/api/CLAUDE.md) | working in the API | Layering (`routes → service`), ledger boundary, locking order, outbox, error conventions, test harness |
| [`apps/web/CLAUDE.md`](../apps/web/CLAUDE.md) | working in the web app | Imports `AGENTS.md` (Next.js 16 differs from training data, so read the bundled docs first), cookie/token rules, Server Action conventions |

Nested files keep the root file short and only load domain rules where they're relevant.

### Skills (procedures) — [`.claude/skills/`](../.claude/skills)

| Skill | Use it to… |
|---|---|
| `new-endpoint` | Add an endpoint the house way: contract in `packages/contracts` → service → route → integration tests (happy path, 400, 401, foreign resource 404, money invariants) |
| `db-migration` | Change the schema safely: edit `schema.ts`, generate, **review the SQL against an expand/contract checklist**, migrate, update seed |
| `write-adr` | Record a decision with the next number, every template section filled in, and indexed |
| `money-movement-checklist` | Before finishing any money change: bigint, ledger boundary, lock order, idempotency, outbox, authz, tests |

### Subagents (reviewers) — [`.claude/agents/`](../.claude/agents)

Read-only reviewers with a narrow brief, so they don't drift into rewriting code:

- **`security-reviewer`** — IDOR, token handling, cookie flags, validation, injection, log redaction, rate limits.
- **`ledger-auditor`** — the 8 money invariants, plus a list of missing tests.

The same briefs are reused by the optional [Claude PR review workflow](../.github/workflows/claude-review.yml).

### Hooks (guardrails) — [`.claude/settings.json`](../.claude/settings.json)

| Event | Script | Effect |
|---|---|---|
| `PreToolUse` Edit/Write | [`protect-files.mjs`](../.claude/hooks/protect-files.mjs) | **Blocks** edits to committed migrations, `.env*` and `package-lock.json` |
| `PreToolUse` Bash | [`guard-bash.mjs`](../.claude/hooks/guard-bash.mjs) | **Blocks** force-push, `--no-verify`, `reset --hard`, `drizzle-kit push`, `DROP DATABASE`, `rm -rf /`, reading `.env`, committing on `main` |
| `PostToolUse` Edit/Write | [`format.mjs`](../.claude/hooks/format.mjs) | Prettier + `eslint --fix` on the edited file; remaining lint errors go straight back to the agent |
| `Stop` | [`verify.mjs`](../.claude/hooks/verify.mjs) | Runs `turbo run typecheck test --filter=...[HEAD]` for changed workspaces; **on failure the agent can't finish** and gets the error output (capped at 3 retries so it can't loop) |

Hooks get JSON on stdin and use exit code `2` to block, with stderr sent back to the agent as feedback. They're plain Node scripts with their own test suite: `npm run test:hooks`, which also runs in CI.

---

## 2. What the guardrails caught while building this repo

These are real incidents from the build, not hypotheticals.

### 2.1 The bash guard blocked its own test command, and was improved
The first smoke test of `guard-bash.mjs` used a command containing the text `git push --force` as test input. The newly active hook blocked the command. A later command that *wrote documentation* mentioning `drizzle-kit push` (inside a heredoc) was also blocked: a **false positive**.
**Fix:** heredoc bodies are now treated as data, not commands, and the regexes became line-scoped (a `.env` rule had matched across newlines). Each false positive became a regression test in [`hooks.test.mjs`](../.claude/hooks/hooks.test.mjs).
**Lesson:** guardrails need tests and iteration like any other code.

### 2.2 A Zod 4 behaviour change, caught by a unit test
`PositiveAmount` used `.regex(...)` followed by `.refine(v => BigInt(v) > 0n)`. In Zod 4, refinements still run after a failed regex, so `"1.5"` made `BigInt()` **throw** instead of returning a validation error. The contracts unit tests caught it before any endpoint used it.

### 2.3 Proving the concurrency test actually protects something
After the 50-parallel-transfer test passed, the row lock (`.for('update')`) was **deliberately removed** (a manual mutation test). The test failed: only 11 of the 30 expected requests were rejected, so balances raced. The lock was restored. A test that never fails proves nothing; this one is proven.

### 2.4 A session-killing race, found during design and fixed test-first
While designing token refresh in `proxy.ts`, a problem came up: an expired access token plus several parallel requests (page + prefetches) means several refreshes with the **same** refresh token. With strict rotation, the 2nd request looks like token theft and revokes the whole session.
**Process:** a failing integration test came first (`[200, 401, 401]`). Then the `db-migration` skill added `refresh_tokens.revoked_reason` (an additive, backwards-compatible column), the service gained a 10 s grace window for *rotated* tokens, and [ADR-0006](../adr/0006-bff-auth.md) records the security trade-off.

### 2.5 A wrong build output path, caught by a container smoke test
The Docker image built fine, but `node dist/migrate.js` failed: tsup had kept the source folder layout (`dist/scripts/migrate.js`). It was caught by actually running the production image against Postgres (migrate → `/ready` → login), not by trusting a green build. Also, a scripted text replacement on `tsup.config.ts` silently didn't apply, because the **format hook had already reflowed that line**; the edit was redone with an exact-match edit tool.

### 2.6 Architecture rules enforced by tests, not just documented
[`src/architecture.test.ts`](../apps/api/src/architecture.test.ts) fails the build if any file outside `modules/ledger` inserts ledger rows or updates balances. A self-review against `apps/api/CLAUDE.md` also found a route opening its own DB transaction (rule: routes never touch `db`), which was moved into the service.

---

## 3. A typical feature loop

1. **Ask** for the change, e.g. "add a monthly statement endpoint".
2. The agent reads `CLAUDE.md` and runs **`/new-endpoint`**. The contract goes in `packages/contracts`, then service, route and tests.
3. On every edit, the **format hook** formats and lints, and the **protect hook** stops edits to applied migrations.
4. If the schema changes, **`/db-migration`** generates and reviews the SQL against the expand/contract table.
5. If money is involved, **`/money-movement-checklist`** runs, and the **`ledger-auditor`** subagent reviews the diff.
6. When the agent tries to finish, the **Stop hook** runs typecheck + tests. Red means it keeps working.
7. A human reviews the PR. **CI** (lint, typecheck, unit + integration + E2E, reconciliation) and the optional **Claude PR review** run.
8. On merge, **deploy.yml** runs migrations, deploys to Render and waits for the new commit SHA on `/health`.

## 4. Before and after agentic development

| Concern | Traditional | In this repo |
|---|---|---|
| Conventions | Wiki page nobody reads | `CLAUDE.md` loaded into every session, versioned with the code |
| Checklists | Memory / PR template | Skills the agent executes step by step |
| "Don't do X" | Code review catches it later | Hooks block it before it happens |
| "Is it done?" | Developer's judgement | Stop hook: typecheck + tests must pass |
| Specialist review | Ask a busy colleague | Subagents with narrow briefs, also used in CI |
| Accountability | — | Human still owns design, review and merge; ADRs record *why* |

The agent speeds up the typing. The engineering judgement lives in the design doc, the ADRs, the tests, and the guardrails above.
