# Digital Bank — agent guide

Fictional retail bank (portfolio project). Customers register, open accounts, deposit simulated money and transfer it.
**Read [docs/system-design.md](docs/system-design.md) before changing architecture.** Decisions live in [adr/](adr/).

## Monorepo map
| Path | What | Rules |
|---|---|---|
| `apps/web` | Next.js 16 UI + BFF (Vercel) | [apps/web/CLAUDE.md](apps/web/CLAUDE.md) |
| `apps/api` | Fastify REST API, owns Postgres (Render) | [apps/api/CLAUDE.md](apps/api/CLAUDE.md) |
| `packages/contracts` | Zod schemas + types shared by web & api — **the API contract** | change here first |
| `packages/tsconfig` | Shared TS config | |
| `docs/` | System design, AI workflow, runbook | |
| `adr/` | Architecture Decision Records | |

## Commands (run from repo root)
```bash
npm run db:up                 # Postgres in Docker (port 5432)
npm run db:migrate            # apply migrations
npm run db:seed               # demo user + system accounts
npm run dev                   # web :3000, api :4000 (Swagger at :4000/docs)
npm run worker                # outbox worker (or WORKER_MODE=inline in apps/api/.env)
npx turbo run lint typecheck test   # what CI runs (api tests need the DB up)
npm run test:e2e              # Playwright (starts api + web itself)
npm run reconcile             # ledger vs cached balances check
npm run format                # prettier
```
Scope a task to one workspace with `--filter`, e.g. `npx turbo run test --filter=@bank/api`.

## Non-negotiable rules
1. **Money is `bigint` minor units (cents).** Never `number`/float for money. Wire format is an integer string. Use `formatMoney` / `parseMoneyInput` from `@bank/contracts`.
2. **Only the ledger module moves money.** Every movement is a balanced double-entry transaction (entries sum to 0) written in one DB transaction. See [ADR-0004](adr/0004-double-entry-ledger.md).
3. **Money-moving endpoints require `Idempotency-Key`.** ([ADR-0005](adr/0005-idempotency-keys.md))
4. **The browser never calls the API.** Web talks to API server-side only (BFF). Tokens live in httpOnly cookies. ([ADR-0006](adr/0006-bff-auth.md))
5. **Contract first:** request/response shapes are defined in `packages/contracts` and imported by both sides. No duplicated types.
6. **Never edit an applied migration** (anything in `apps/api/drizzle/` already committed). Generate a new one. A hook enforces this.
7. **Tests ship with the change.** Every API endpoint has integration tests against real Postgres (no DB mocks). User-facing flows get a Playwright test.
8. **Architecture changes need an ADR.** Use the `write-adr` skill.
9. Secrets only via env vars (`.env` is git-ignored, see `.env.example`). Never log tokens, passwords or full request bodies.

## Skills & agents available
- `/new-endpoint` — add an API endpoint end to end (contract → route → service → test).
- `/db-migration` — safe schema change workflow.
- `/write-adr` — record an architecture decision.
- `/money-movement-checklist` — run before finishing any ledger/transfer/deposit change.
- Subagents: `security-reviewer` (authz/IDOR/secrets), `ledger-auditor` (money invariants). Use them on any PR touching auth or money.

## Hooks (automatic — see .claude/settings.json)
Edits to applied migrations, `.env*` and lockfiles are blocked; dangerous shell commands are blocked; edited files are auto-formatted and linted; when you stop, typecheck + tests run for changed workspaces and you must fix failures before finishing.

## Workflow
Work on a feature branch, small commits using Conventional Commits (`feat:`, `fix:`, `docs:`…). Don't commit to `main`.
