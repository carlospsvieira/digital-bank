# Runbook

Operational guide: local setup, configuration, data integrity checks, deployment and troubleshooting.

## Local development

Prerequisites: Node.js 22+, Docker.

```bash
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
npm run db:up        # Postgres 16 on :5432 (also creates bank_test for tests)
npm run db:migrate
npm run db:seed      # demo@digitalbank.dev / demo-password-123 (+ alex@digitalbank.dev)
npm run dev          # web :3000, api :4000 (Swagger UI: http://localhost:4000/docs)
npm run worker       # optional: standalone outbox worker (or set WORKER_MODE=inline)
```

Full stack in containers (API image + DB): `docker compose --profile full up --build`.

## Configuration

### API (`apps/api`)
| Variable | Required | Default | Notes |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | Postgres URL. On Neon use the **pooled** URL (`-pooler` host) with `sslmode=require`. |
| `JWT_SECRET` | ✅ | — | ≥ 32 chars. `openssl rand -base64 48`. Rotating it logs everyone out. |
| `PORT` / `HOST` | | `4000` / `0.0.0.0` | |
| `LOG_LEVEL` | | `info` | pino level |
| `WORKER_MODE` | | `separate` | `inline` runs the outbox poller in the API process (free hosting) |
| `ACCESS_TOKEN_TTL_SECONDS` | | `900` | |
| `REFRESH_TOKEN_TTL_DAYS` | | `7` | |
| `TEST_DATABASE_URL` | tests | `postgres://bank:bank@localhost:5432/bank_test` | Truncated between tests. Never point at real data. |

Config is validated with Zod at boot ([`config.ts`](../apps/api/src/config.ts)). A bad value stops the process with a readable error.

### Web (`apps/web`)
| Variable | Required | Notes |
|---|---|---|
| `API_URL` | ✅ | Server-side only (never `NEXT_PUBLIC_`). E.g. `https://digital-bank-api.onrender.com` |
| `COOKIE_SECURE` | | Defaults to `true` in production. Set `false` only for plain-http local E2E. |

## Database

- **Migrations** live in `apps/api/drizzle/` and are append-only. Workflow: [`.claude/skills/db-migration`](../.claude/skills/db-migration/SKILL.md).
- **Apply:** `npm run db:migrate` (uses `DATABASE_URL`). Production migrations run in CI before each deploy.
- **Integrity check:** `npm run reconcile` verifies that the global ledger sum is 0 and every cached balance equals `SUM(entries)`. It exits `1` on any mismatch. CI runs it after the E2E suite.
- **Ledger tables are append-only** (enforced by triggers). To correct a mistake, post a reversing transaction through the ledger service; never `UPDATE`/`DELETE`.

## Deploying

Architecture and rationale: [ADR-0009](../adr/0009-free-tier-hosting.md). One-time setup (about 20 minutes):

### 1. Database — Neon
1. Create a free project at neon.tech (region close to Render's, e.g. US West/Oregon).
2. Copy **two** connection strings: the *pooled* one (host contains `-pooler`) and the *direct* one.
3. Seed demo data once, from your machine:
   `DATABASE_URL="<direct url>" npm run db:migrate && DATABASE_URL="<direct url>" npm run db:seed`

### 2. API — Render
1. Render dashboard → **New → Blueprint** → connect this repo. It reads [`render.yaml`](../render.yaml).
2. Set `DATABASE_URL` = Neon **pooled** URL. `JWT_SECRET` is generated automatically.
3. After the first deploy, note the URL (e.g. `https://digital-bank-api.onrender.com`) and check `/ready`.
4. Settings → **Deploy Hook** → copy the URL.

### 3. Web — Vercel
1. Vercel → **Add New Project** → import the repo, **Root Directory: `apps/web`** (it detects Next.js + Turborepo).
2. Environment variable: `API_URL` = the Render URL.
3. Deploy. PRs get preview deployments automatically.

### 4. GitHub
- Settings → Environments → create **`production`**.
- **Secrets:** `PROD_DATABASE_DIRECT_URL` (Neon direct URL), `RENDER_DEPLOY_HOOK_URL`.
- **Variables:** `DEPLOY_ENABLED=true`, `API_URL` (Render URL), `WEB_URL` (Vercel URL).
- Optional: secret `ANTHROPIC_API_KEY` enables the Claude PR review workflow.

### Release flow
Merge to `main` → **CI** → **Deploy** workflow: migrate Neon → trigger Render → wait until `/health` reports the new commit SHA and `/ready` passes → check the web URL. Vercel deploys the web app from the same push.

**Migration safety:** migrations run *before* the new API is live, so they must work with the currently running code (expand/contract). Never drop or rename in the same release that stops using a column.

### Rollback
- **API:** Render → Deploys → *Rollback* to the previous deploy.
- **Web:** Vercel → Deployments → *Promote* the previous one.
- **Database:** migrations are forward-only. Ship a new migration that reverts the change. Expand/contract keeps the previous app version compatible, so app rollbacks don't need DB rollbacks.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| First page load in production takes ~30–60 s | Render free instance waking from sleep. Expected; see ADR-0009. |
| "The bank API is unavailable" in the UI | API down or asleep; check `API_URL` and `<api>/ready`. |
| Logged out unexpectedly | Refresh token reused outside the 10 s grace window (treated as theft) or `JWT_SECRET` rotated. Check `audit_log` for `auth.refresh_reuse_detected`. |
| API exits with `Invalid environment configuration` | Missing or invalid env var; the message lists which. |
| `ledger transaction … is unbalanced` | A code path bypassed `postTransaction()`. The DB trigger rejected it (as designed). Run the `ledger-auditor` subagent. |
| Tests fail with connection refused | `npm run db:up`. The Claude Stop hook skips DB tests automatically when Postgres is down. |
| Outbox events stuck in `pending` | No worker running: `npm run worker` or `WORKER_MODE=inline`. `failed` rows are dead letters; inspect `last_error`. |
