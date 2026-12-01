# Architecture Decision Records

Each significant decision is recorded with its context, alternatives and consequences. Copy [`template.md`](template.md) (or use the `write-adr` Claude Code skill) for new ones.

| # | Decision | Status |
|---|---|---|
| [0001](0001-stack-choice.md) | Stack choice (TypeScript, Next.js, Fastify, Postgres) | Accepted |
| [0002](0002-monorepo-separate-api.md) | Monorepo with a separate API service | Accepted |
| [0003](0003-postgres-drizzle.md) | PostgreSQL with Drizzle ORM | Accepted |
| [0004](0004-double-entry-ledger.md) | Double-entry ledger with integer minor units | Accepted |
| [0005](0005-idempotency-keys.md) | Idempotency keys for money endpoints | Accepted |
| [0006](0006-bff-auth.md) | BFF auth with httpOnly cookies + rotating refresh tokens | Accepted |
| [0007](0007-transactional-outbox.md) | Transactional outbox for domain events | Accepted |
| [0008](0008-ai-assisted-development.md) | AI-assisted development workflow (Claude Code) | Accepted |
| [0009](0009-free-tier-hosting.md) | Free-tier hosting (Vercel + Render + Neon) | Accepted |
