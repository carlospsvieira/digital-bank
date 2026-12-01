---
name: new-endpoint
description: Add a new REST endpoint to apps/api end to end — contract schema in packages/contracts, route, service, integration tests, and (if user-facing) the web BFF call. Use whenever the user asks for a new API route or operation.
---

# Add an API endpoint

Follow these steps in order. Don't skip the tests.

## 1. Contract first — `packages/contracts/src/<area>.ts`

- Define request body / params / query and response schemas with Zod.
- Money fields: `PositiveAmount` for input, `MinorUnits` for output (integer strings). Never `z.number()` for money.
- Export types with `z.infer`. Re-export from `src/index.ts` if it's a new file.
- If you add an error case, add its code to `ErrorCode` in `src/errors.ts` (and its HTTP status in `apps/api/src/lib/errors.ts`).

## 2. Service — `apps/api/src/modules/<module>/service.ts`

- Business logic only. Takes `db` (or `tx`) and plain inputs, returns domain rows with `bigint` money.
- Authorization: always filter by `userId`; for resources owned by others throw `new AppError('not_found')` (404, not 403).
- Money movement? Call `postTransaction()` from the ledger module inside `db.transaction`, wrap the request in `withIdempotency`, and then run the `money-movement-checklist` skill.
- Side effects → `enqueue(tx, …)` (outbox). Audit-worthy → `audit(tx, …)`.

## 3. Route — `apps/api/src/modules/<module>/routes.ts`

- Use the Zod type provider and declare `schema: { body, params, querystring, response, tags, security }`.
- Protected routes use `onRequest: [app.authenticate]`; the user id is `request.user.sub`.
- Map domain → wire with a small `toXxxDto()` function (bigint → string, Date → ISO string).
- Register new modules in `src/app.ts`.

## 4. Integration tests — `apps/api/src/modules/<module>/<module>.test.ts`

Use `createTestApp()` and helpers from `apps/api/test/helpers.ts`. Cover at minimum:

- happy path (status + response shape),
- validation error (400 `validation_error`),
- unauthenticated (401),
- another user's resource (404),
- for money: insufficient funds, idempotent replay, and `await expectLedgerBalanced()`.

## 5. Web (if the UI needs it)

- Add a typed function in `apps/web/lib/api.ts` using the contract types.
- Mutations go in a Server Action; see `apps/web/CLAUDE.md`.

## 6. Verify

```bash
npx turbo run typecheck lint test --filter=@bank/api --filter=@bank/contracts
```

Open `http://localhost:4000/docs` to confirm the endpoint appears in the OpenAPI docs.
