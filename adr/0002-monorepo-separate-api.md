# ADR-0002: Monorepo with a Separate API Service

* **Status:** Accepted
* **Date:** 2026-12-01
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
Next.js can host API logic itself (route handlers, Server Actions talking to the DB). For a bank, the domain rules (ledger, transfers, idempotency) are the core asset and should not depend on a UI framework. We also want to show the trade-offs of running more than one deployable.

## Decision
We will use a **monorepo** (npm workspaces + Turborepo) containing:
* `apps/web` — Next.js, acting only as UI + Backend-for-Frontend. It never touches the database.
* `apps/api` — Fastify REST API that owns the database and all business rules.
* `packages/contracts` — Zod schemas/types shared by both.
* `packages/tsconfig` — shared TypeScript config.

## Alternatives Considered

### Alternative 1: Next.js only (route handlers + DB access in Server Actions)
* **Pros:** One deployable, less code, no extra network hop.
* **Cons:** Domain is coupled to the web framework; harder to add a mobile client; serverless functions are a poor fit for long-lived DB pools and background workers.

### Alternative 2: Polyrepo (one repo per service)
* **Pros:** Independent versioning.
* **Cons:** Contract changes need coordinated PRs and published packages; too much overhead for one team.

## Consequences

### Positive (Pros)
* Clear boundary: UI changes can't bypass business rules.
* One PR can change contract + API + UI atomically; Turborepo caches tasks per workspace.
* API can scale and deploy independently (Render) from the web (Vercel).

### Negative / Neutral (Cons & Technical Debt)
* Extra network hop (web → api) on every request.
* Two deployables, two sets of env vars, cold starts on the free API tier.

## Compliance & Validation
* `apps/web` has no database dependency (checked in code review and by the `security-reviewer` subagent).
* CI runs `turbo run lint typecheck test build` across all workspaces.
