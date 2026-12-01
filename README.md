# Digital Bank

> **Disclaimer:** The bank is fictional, all data is fake, and it is not affiliated with any real financial institution.

A small but realistic digital bank: customers register, open accounts, deposit (simulated) money and transfer it to each other. It's built to show **how money-movement systems are designed and built correctly**, using an **AI-assisted engineering workflow** with guardrails that live in the repo.

**Live demo:** _web: `<your Vercel URL>` · API docs: `<your Render URL>/docs`_ — login `demo@digitalbank.dev` / `demo-password-123`
(The API runs on a free tier and may take ~30–60 s to wake up.)

---

## Highlights

| Area | What's implemented | Where |
|---|---|---|
| **System design** | Interview-style design doc: requirements, estimates, architecture, data model, sequence diagrams, scaling path, trade-offs | [docs/system-design.md](docs/system-design.md) |
| **Decisions** | 9 Architecture Decision Records | [adr/](adr/) |
| **Double-entry ledger** | Every movement is a balanced journal entry; `bigint` cents end to end; append-only, enforced by **Postgres triggers** as well as app code | [ledger/service.ts](apps/api/src/modules/ledger/service.ts), [migration](apps/api/drizzle/0001_ledger_invariants.sql) |
| **Concurrency** | `SELECT … FOR UPDATE` in sorted-id order (no deadlocks); tested with 50 parallel transfers and A↔B storms | [payments.test.ts](apps/api/src/modules/payments/payments.test.ts) |
| **Idempotency** | `Idempotency-Key` stored in the same DB transaction; replays return the original response; double-clicks move money once | [idempotency.ts](apps/api/src/lib/idempotency.ts) |
| **Reliable events** | Transactional outbox + `SKIP LOCKED` worker, retries with backoff, dead letters | [outbox/](apps/api/src/modules/outbox) |
| **Security** | BFF pattern (browser never sees tokens), httpOnly cookies, argon2id, rotating refresh tokens with reuse detection, rate limiting, IDOR-safe 404s, log redaction | [ADR-0006](adr/0006-bff-auth.md) |
| **Contract-first API** | Zod schemas shared by web and API → validation + types + OpenAPI from one source | [packages/contracts](packages/contracts/src) |
| **Testing** | Unit, real-Postgres integration (no DB mocks), architecture fitness test, Playwright E2E, ledger reconciliation in CI | [CI workflow](.github/workflows/ci.yml) |
| **Delivery** | Docker image, Render blueprint (IaC), migrate → deploy → verify-SHA pipeline, Vercel previews | [deploy.yml](.github/workflows/deploy.yml), [runbook](docs/runbook.md) |
| **AI-assisted workflow** | CLAUDE.md hierarchy, 4 skills, 2 reviewer subagents, 4 hooks (with tests), Claude PR review | [docs/ai-workflow.md](docs/ai-workflow.md) |

## Architecture

```mermaid
flowchart LR
    U[Browser] -->|httpOnly cookies| W[apps/web<br/>Next.js 16 · BFF<br/><i>Vercel</i>]
    W -->|Bearer JWT, server-side only| A[apps/api<br/>Fastify + Zod<br/><i>Render</i>]
    A -->|one transaction per movement| DB[(Postgres<br/><i>Neon</i>)]
    A -. outbox poller .-> DB
    C[packages/contracts<br/>Zod schemas] -.-> W
    C -.-> A
```

A transfer, end to end: the form renders with an idempotency key → Server Action validates it with the shared schema → API locks both accounts in id order, checks the balance, writes 2 ledger entries + transfer + outbox event + audit row + idempotency response **in one transaction** → the worker delivers `transfer.completed`. The full walkthrough with sequence diagrams is in the [system design](docs/system-design.md#6-deep-dives).

## Tech stack

TypeScript · Next.js 16 (App Router, Server Actions, `proxy.ts`) · React 19 · Tailwind v4 · Fastify 5 · Zod 4 · Drizzle ORM · PostgreSQL 16 · Vitest · Playwright · Turborepo (npm workspaces) · Docker · GitHub Actions · Vercel · Render · Neon · Claude Code

## Quickstart

Requires Node.js 22+ and Docker.

```bash
npm install
cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env.local
npm run db:up && npm run db:migrate && npm run db:seed
npm run dev
```

- Web: http://localhost:3000 (`demo@digitalbank.dev` / `demo-password-123`)
- API + Swagger UI: http://localhost:4000/docs

```bash
npx turbo run lint typecheck test   # everything CI runs (DB must be up)
npm run test:e2e                    # Playwright, starts api + web itself
npm run reconcile                   # ledger integrity check
npm run test:hooks                  # tests for the Claude Code hooks
```

## Repository tour

```
apps/web            Next.js UI + BFF          → apps/web/CLAUDE.md
apps/api            REST API, ledger, outbox  → apps/api/CLAUDE.md
packages/contracts  shared Zod schemas, money helpers
docs/               system-design · ai-workflow · runbook
adr/                architecture decision records
.claude/            hooks · skills · subagents · settings
.github/workflows   ci · deploy · claude-review
```

## Docs

- [System design](docs/system-design.md): start here.
- [AI-assisted workflow](docs/ai-workflow.md): how the agent is guided and constrained, and what it caught.
- [Runbook](docs/runbook.md): configuration, deployment (free tier), troubleshooting.
- [ADRs](adr/README.md)
