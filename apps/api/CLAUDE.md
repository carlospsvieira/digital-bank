# apps/api — Fastify REST API (owns the database)

## Layout
```
src/
  server.ts            entrypoint: build app, listen, optionally start inline outbox worker
  worker.ts            entrypoint: standalone outbox worker
  app.ts               buildApp(): plugins, error handler, routes
  config.ts            env vars validated with Zod (fails fast at boot)
  db/schema.ts         Drizzle schema — single source of truth for tables
  db/client.ts         pg Pool + drizzle instance, `Db` / `Tx` types
  lib/                 errors (AppError → problem+json), auth plugin, idempotency
  modules/<name>/      routes.ts (HTTP only) → service.ts (rules + transactions)
    auth/ accounts/ ledger/ payments/ (deposits + transfers) outbox/ audit/
scripts/               migrate, seed, reconcile
drizzle/               generated SQL migrations (append-only!)
test/                  integration test helpers
```

## Rules
- **Layering:** `routes.ts` parses/validates HTTP (schemas from `@bank/contracts`) and calls a service. Business rules and transactions live in `service.ts`. Routes never touch `db` directly.
- **Ledger boundary:** only `modules/ledger/` may insert `ledger_entries` / `ledger_transactions` or change `accounts.balance`. Other modules call `postTransaction(tx, …)`. `src/architecture.test.ts` fails the build if this is violated.
- **One DB transaction per money movement**, using `db.transaction(async (tx) => …)`. Pass `tx` down — never mix `db` and `tx` inside one operation.
- **Locking:** lock account rows with `.for('update')` **ordered by id** before reading balances (see `ledger.service.ts`).
- **Idempotency:** money-moving routes wrap their work in `withIdempotency(...)` inside the same transaction.
- **Side effects** (notifications, etc.) go to the outbox via `enqueue(tx, event)` — never call external services inside a transaction.
- **Audit:** security- and money-relevant actions call `audit(tx, …)`.
- **Errors:** throw `AppError` with an `ErrorCode` from contracts. Unknown resources owned by someone else → `not_found` (404), never 403.
- **Money:** `bigint` everywhere; convert to string only in the response mapper.
- **Logging:** use `request.log` / `app.log` (pino). Never log passwords, tokens, or full bodies (redaction is configured in `app.ts`).

## Migrations
1. Edit `src/db/schema.ts`.
2. `npm run db:generate -- --name <change>` → review the SQL in `drizzle/`.
3. `npm run db:migrate`.
Custom SQL (triggers, constraints): `npm run db:generate -- --custom --name <change>` and write SQL into the generated file **before** committing.
Never edit a committed migration — hooks block it. Use expand/contract for breaking changes. See the `db-migration` skill.

## Tests
- `*.test.ts` next to the code. Unit tests need no DB.
- Integration tests use `test/helpers.ts` → `createTestApp()` which runs against `TEST_DATABASE_URL` (default `postgres://bank:bank@localhost:5432/bank_test`), migrated once per run and truncated between tests.
- Use `app.inject()` — no real HTTP server.
- Any test that moves money must end with `await expectLedgerBalanced()`.
