# ADR-0001: Stack Choice

* **Status:** Accepted
* **Date:** 2026-09-15 (revised 2026-12-01)
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
We need a stack for a portfolio-grade digital bank: a web UI, an HTTP API holding the business rules, and a relational database. Constraints: one developer, $0 hosting, a stack that employers recognise in 2026, and strong TypeScript support end to end so types flow from DB → API → UI.

## Decision
We will use **TypeScript everywhere** with:
* **Web:** Next.js 16 (App Router, Server Components, Server Actions) + React 19 + Tailwind CSS v4.
* **API:** Node.js 22 + Fastify 5 + Zod (validation and OpenAPI generation).
* **Database:** PostgreSQL 16 accessed through Drizzle ORM (see ADR-0003).
* **Testing:** Vitest (unit + integration), Playwright (E2E).
* **Tooling:** npm workspaces + Turborepo (see ADR-0002), ESLint, Prettier, GitHub Actions.

## Alternatives Considered

### Alternative 1: Java/Spring Boot or Kotlin API
* **Pros:** The banking industry standard; mature transaction management.
* **Cons:** Two languages and two toolchains for one developer; can't share contract types with the UI.

### Alternative 2: NestJS instead of Fastify
* **Pros:** Opinionated module/DI structure.
* **Cons:** Heavy decorators and framework magic; Fastify + plain modules shows the layering explicitly and is faster.

## Consequences

### Positive (Pros)
* One language; shared Zod contracts give compile-time safety across the network boundary.
* A modern, in-demand stack.

### Negative / Neutral (Cons & Technical Debt)
* Node's single-threaded model means CPU-heavy work (argon2) must be kept small or offloaded.
* Next.js 16 has breaking changes vs. older versions (e.g. `middleware` → `proxy`); contributors must read the bundled docs (enforced via `apps/web/AGENTS.md`).

## Compliance & Validation
* `tsc --noEmit` and ESLint run in CI for every workspace.
