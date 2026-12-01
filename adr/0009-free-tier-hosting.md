# ADR-0009: Hosting on Free Tiers (Vercel + Render + Neon)

* **Status:** Accepted
* **Date:** 2026-12-01
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
The project must be publicly reachable for a portfolio at $0/month: a Next.js frontend, a long-running Node API and Postgres.

## Decision
* **Web → Vercel (Hobby):** first-class Next.js support, preview deploys per PR.
* **API → Render free web service** from `apps/api/Dockerfile`, configured as code in `render.yaml`.
* **Postgres → Neon (free):** managed serverless Postgres with a pooled connection string.
* **Outbox worker** runs inline in the API process (`WORKER_MODE=inline`), since free tiers don't include background workers.
* **CD:** GitHub Actions on `main` runs migrations against Neon, triggers the Render deploy hook and smoke-tests `/ready`. Vercel deploys through its Git integration.

## Alternatives Considered

### Alternative 1: Fly.io / Railway
* **Pros:** No sleeping, better DX for containers.
* **Cons:** No longer have a permanent free tier (trial credits only).

### Alternative 2: Koyeb free instance
* **Pros:** Docker deploys, free tier.
* **Cons:** Smaller ecosystem; Render's Blueprint (`render.yaml`) is a clearer infrastructure-as-code example.

### Alternative 3: Supabase Postgres
* **Pros:** Generous free Postgres.
* **Cons:** Brings its own auth/API layer we wouldn't use; free projects pause after inactivity.

## Consequences

### Positive (Pros)
* $0 hosting, real HTTPS URLs, infrastructure as code, automated deploys.
* Because the browser only talks to the BFF, cross-domain cookies/CORS are not an issue.

### Negative / Neutral (Cons & Technical Debt)
* Render free instances sleep after inactivity → first request takes ~30–60 s.
* No SLA; free-tier limits change, so they need checking periodically.

## Compliance & Validation
* Deploy workflow smoke-tests `/ready`; the runbook documents the one-time setup.
