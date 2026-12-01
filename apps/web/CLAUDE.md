@AGENTS.md

# apps/web — Next.js UI + Backend-for-Frontend

## Before writing Next.js code

Next.js 16 differs from older versions. Read the relevant file in `node_modules/next/dist/docs/01-app/` first — notably:
`01-getting-started/16-proxy.md` (`middleware.ts` is now `proxy.ts`), `07-mutating-data.md` (Server Actions), `02-guides/authentication.md`, `02-guides/forms.md`.

## Architecture rules

- **BFF only.** All API calls go through `lib/api.ts` (marked `server-only`). Never `fetch` the API from a Client Component, never expose `API_URL` as `NEXT_PUBLIC_*`.
- **Tokens** live only in httpOnly cookies managed by `lib/session.ts`. Never pass tokens to client components or into props.
- **Mutations** are Server Actions in `app/**/actions.ts` that validate input with schemas from `@bank/contracts` and return `{ error }` state for `useActionState`.
- **Money-moving forms** must send an `Idempotency-Key` generated when the form is rendered (hidden input), so double submits are safe.
- **Money display:** `formatMoney()` from `@bank/contracts`. Input parsing: `parseMoneyInput()`. Never `parseFloat` for money.
- **Route protection** is in `proxy.ts` (cheap cookie check) _and_ in each protected page via `requireSession()` (real check). Don't rely on the proxy alone.
- No database access from this app, ever.

## UI conventions

- Tailwind v4 utility classes; shared primitives in `components/ui.tsx`.
- Every input has a `<label>`; errors render in an element with `role="alert"`.
- Server Components by default; add `'use client'` only for interactivity.

## Tests

- Component tests: `__tests__/*.test.tsx` (Vitest + Testing Library).
- E2E: `e2e/*.spec.ts` (Playwright). The config starts api + web; the DB must be up and migrated.
