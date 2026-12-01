# Digital Bank — System Design

> A fictional retail bank: customers sign up, open accounts, deposit simulated money and transfer it.
> This document follows the structure of a system-design interview, so it works both as the project's
> architecture reference and as a learning guide. Decisions are recorded as ADRs in [`/adr`](../adr).

---

## 1. Requirements

### Functional
| # | Requirement |
|---|---|
| F1 | A customer can register, log in and log out. |
| F2 | A customer can open checking and savings accounts (single currency: USD). |
| F3 | A customer can deposit (simulated) money into their account. |
| F4 | A customer can transfer money between their own accounts or to another customer's account by account number. |
| F5 | A customer can see balances and a paginated transaction history per account. |
| F6 | Every money movement produces an audit trail and a domain event (e.g. "transfer completed" notification). |

### Non-functional
| Quality | Target | Why |
|---|---|---|
| **Correctness / consistency** | Money is never created or destroyed; no double-spend; no negative balances. | It's a bank. We choose **consistency over availability** (CP) for the write path. |
| **Idempotency** | A retried request has *exactly-once effect*. | Networks fail; clients retry; users double-click. |
| **Security** | OWASP Top 10 covered; no account access across users (IDOR); secrets never in code. | Financial + PII data. |
| **Latency** | p95 < 300 ms for reads and transfers (excluding free-tier cold starts). | Good UX. |
| **Availability** | Best effort (99.5%) on free hosting. | Portfolio project; documented trade-off. |
| **Auditability** | Ledger is append-only; balances are derivable from entries. | Regulatory reality for banks. |
| **Observability** | Structured logs with request IDs; health/readiness probes. | Debuggability in production. |

### Out of scope
Multi-currency/FX, card processing, KYC, real payment rails (ACH/SEPA/PIX), interest, statements as PDF, admin back-office. See [§11](#11-trade-offs--out-of-scope).

---

## 2. Back-of-envelope estimates

Assume a realistic *small* neobank to sanity-check the design (the portfolio deployment is tiny, but the architecture should not fall over at this size):

| Metric | Assumption | Result |
|---|---|---|
| Users | 1 M registered, 10% daily active | 100 k DAU |
| Transfers | 2 per DAU per day | 200 k/day ≈ **2.3 TPS avg**, ~25 TPS peak (10× burst) |
| Reads | 20 page views per DAU | 2 M/day ≈ 23 RPS avg, ~250 RPS peak |
| Ledger rows | 2 entries per transfer/deposit | ~400 k rows/day ≈ **146 M rows/year** |
| Storage | ~150 bytes/entry incl. indexes ×2 | ~45 GB/year |

**Takeaways:** a single well-indexed Postgres primary comfortably handles this (thousands of TPS are realistic). The write path is *not* a scaling problem at this size — **correctness under concurrency is**. Reads can be offloaded to replicas later. The ledger table is the one that grows forever → partition by time when it gets large ([§10](#10-scaling-path)).

---

## 3. High-level architecture

```mermaid
flowchart LR
    U[Browser] -->|HTTPS, httpOnly session cookies| W

    subgraph Vercel
      W[apps/web<br/>Next.js 16<br/>UI + BFF]
    end

    subgraph Render
      A[apps/api<br/>Fastify + Zod<br/>REST /v1]
      K[Outbox worker<br/>inline in prod,<br/>separate process locally]
    end

    subgraph Neon
      DB[(Postgres)]
    end

    W -->|server-to-server<br/>Bearer JWT| A
    A -->|SQL, single transaction| DB
    K -->|poll outbox<br/>FOR UPDATE SKIP LOCKED| DB
    K -.->|deliver events| N[Notifications / audit sink<br/>logs today]
```

| Component | Responsibility | Tech |
|---|---|---|
| **apps/web** | Renders UI (Server Components), handles forms (Server Actions), keeps tokens in httpOnly cookies, guards routes (`proxy.ts`). Acts as a **Backend-for-Frontend**: the browser never calls the API directly. | Next.js 16, React 19, Tailwind v4 |
| **apps/api** | Owns all business rules and the database. Auth, accounts, ledger, transfers, idempotency, audit, outbox. Publishes an OpenAPI spec. | Fastify 5, Zod, Drizzle ORM, pino |
| **Outbox worker** | Reads committed domain events and delivers them with retries. | Same codebase as the API |
| **packages/contracts** | Zod schemas + TS types shared by web and API — one source of truth for the API contract. | Zod |
| **Postgres** | System of record. ACID transactions and row locks are what make the ledger correct. | Postgres 16 (Neon in prod) |

**Why a separate API instead of Next.js route handlers?** See [ADR-0002](../adr/0002-monorepo-separate-api.md). In short: the domain doesn't depend on a UI framework, the API can serve future mobile clients, and it scales/deploys independently — while a monorepo keeps it a single PR to change a contract on both sides.

---

## 4. API design

REST, JSON, versioned under `/v1`. Request and response bodies are validated with Zod; OpenAPI is generated from the same schemas and served at `/docs`.

| Method | Path | Notes |
|---|---|---|
| POST | `/v1/auth/register` | Creates user + first checking account. Rate limited. |
| POST | `/v1/auth/login` | Returns access token (JWT, 15 min) + refresh token (opaque, 7 days). Rate limited. |
| POST | `/v1/auth/refresh` | **Rotates** the refresh token; reuse of an old one revokes the whole family. |
| POST | `/v1/auth/logout` | Revokes refresh token. |
| GET | `/v1/me` | Current user. |
| GET | `/v1/accounts` | Caller's accounts with balances. |
| POST | `/v1/accounts` | Open checking/savings. |
| GET | `/v1/accounts/:id` | 404 if not the caller's (never 403 → don't leak existence). |
| GET | `/v1/accounts/:id/transactions?cursor=&limit=` | Keyset pagination on `(created_at, id)`. |
| POST | `/v1/deposits` | **Requires `Idempotency-Key`.** |
| POST | `/v1/transfers` | **Requires `Idempotency-Key`.** |
| GET | `/v1/transfers/:id` | |
| GET | `/health`, `/ready` | Liveness / readiness (DB ping). |

**Conventions**
- Money is a **string of integer minor units** on the wire (`"amount": "1250"` = $12.50) so that JSON number precision never matters.
- Errors use [RFC 7807](https://www.rfc-editor.org/rfc/rfc7807) `application/problem+json`: `{ type, title, status, detail, code }`.
- Pagination is cursor-based (stable under concurrent inserts, O(log n) with an index), not offset-based.

---

## 5. Data model

```mermaid
erDiagram
    users ||--o{ accounts : owns
    users ||--o{ refresh_tokens : has
    accounts ||--o{ ledger_entries : "posted to"
    ledger_transactions ||--|{ ledger_entries : "has ≥2"
    transfers ||--|| ledger_transactions : "settled by"
    users ||--o{ idempotency_keys : sends

    users {
        uuid id PK
        text email UK
        text password_hash
        text name
        timestamptz created_at
    }
    accounts {
        uuid id PK
        uuid user_id FK "null = system account"
        text number UK
        text type "checking | savings | system"
        text currency "USD"
        text status "active | closed"
        bigint balance "cached SUM(entries)"
        timestamptz created_at
    }
    ledger_transactions {
        uuid id PK
        text kind "deposit | transfer"
        text description
        timestamptz created_at
    }
    ledger_entries {
        uuid id PK
        uuid transaction_id FK
        uuid account_id FK
        bigint amount "signed minor units"
        timestamptz created_at
    }
    transfers {
        uuid id PK
        uuid from_account_id FK
        uuid to_account_id FK
        bigint amount
        text status
        uuid ledger_transaction_id FK
        uuid created_by FK
        timestamptz created_at
    }
    idempotency_keys {
        uuid user_id PK
        text key PK
        text request_hash
        int response_status
        jsonb response_body
        timestamptz expires_at
    }
    outbox_events {
        uuid id PK
        text type
        jsonb payload
        text status "pending | processed | failed"
        int attempts
        timestamptz available_at
    }
    audit_log {
        uuid id PK
        uuid actor_id
        text action
        text entity_id
        jsonb metadata
        timestamptz created_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
```

### Double-entry ledger ([ADR-0004](../adr/0004-double-entry-ledger.md))
Every money movement is a `ledger_transaction` with **at least two `ledger_entries` whose amounts sum to zero**. A $50 transfer from A to B:

| account | amount |
|---|---|
| A | −5000 |
| B | +5000 |

A deposit moves money from the system account `external-funding` (allowed to go negative — it represents the outside world) to the customer account. Consequences:
- Money can't appear or disappear: `SUM(all entries) = 0`, always.
- A balance **is** `SUM(entries WHERE account_id = X)`. `accounts.balance` is a cache of that sum, updated in the same DB transaction, so it can always be checked against the entries (`npm run reconcile`).
- The ledger is **append-only**. Corrections are new reversing transactions, never UPDATE/DELETE.

**Defence in depth:** a deferred constraint trigger in Postgres rejects any transaction whose entries don't sum to zero, a `CHECK` on customer accounts forbids negative balances, and the app checks both before writing.

---

## 6. Deep dives

### 6.1 Transfer: locking + idempotency

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Web (BFF)
    participant A as API
    participant DB as Postgres

    B->>W: submit transfer form (Server Action)
    Note over W: Idempotency-Key generated<br/>when the form was rendered
    W->>A: POST /v1/transfers + Bearer JWT + Idempotency-Key
    A->>DB: BEGIN
    A->>DB: INSERT idempotency_keys (key,user,hash) ON CONFLICT DO NOTHING
    alt key already exists
        A->>DB: SELECT stored response (waits if in-flight row is locked)
        A-->>W: replay stored response (same status + body)
    else new key
        A->>DB: SELECT … FROM accounts WHERE id IN (a,b) ORDER BY id FOR UPDATE
        Note over A,DB: lock both rows in deterministic order → no deadlocks
        A->>A: check ownership, status, currency, balance ≥ amount
        A->>DB: INSERT ledger_transaction + 2 entries
        A->>DB: UPDATE accounts SET balance = balance ± amount
        A->>DB: INSERT transfers, outbox_events, audit_log
        A->>DB: UPDATE idempotency_keys SET response = …
        A->>DB: COMMIT
        A-->>W: 201 Created
    end
    W-->>B: redirect / show result
```

Key points:
1. **Everything happens in one DB transaction.** The idempotency record, the ledger, the balance cache, the business record, the event and the audit row commit together or not at all.
2. **Pessimistic locking** (`SELECT … FOR UPDATE`) serialises concurrent transfers that touch the same account. We chose it over optimistic concurrency (version column + retry) because contention on a single account is the normal case (e.g. salary account), and a lock wait is cheaper and simpler than a retry storm.
3. **Deterministic lock order** (sort account ids) prevents the classic A→B / B→A deadlock.
4. **Idempotency key scope** is `(user_id, key)`. The request body is hashed; reusing a key with a *different* body → `422 idempotency_key_reused`. Keys expire after 24 h.
5. A concurrency integration test fires 50 parallel transfers at one account and asserts it never overdraws and the ledger still sums to zero.

### 6.2 Authentication: BFF + rotating refresh tokens ([ADR-0006](../adr/0006-bff-auth.md))

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Web (BFF)
    participant A as API
    B->>W: POST login form
    W->>A: POST /v1/auth/login
    A-->>W: { accessToken (JWT 15m), refreshToken (opaque 7d) }
    W-->>B: Set-Cookie (httpOnly, Secure, SameSite=Lax) ×2
    B->>W: GET /dashboard (cookies)
    W->>A: GET /v1/accounts  Authorization: Bearer <access>
    alt access expired (401)
        W->>A: POST /v1/auth/refresh <refresh>
        A-->>W: new pair (old refresh revoked)
        W->>A: retry original request
    end
```

- Tokens never reach browser JavaScript → XSS can't steal them.
- `SameSite=Lax` + Server Actions (which Next.js protects with Origin checks) mitigate CSRF.
- Refresh tokens are stored **hashed** (SHA-256) and belong to a *family*; presenting an already-rotated token is treated as theft and revokes the family.
- Passwords are hashed with **argon2id**.

### 6.3 Transactional outbox ([ADR-0007](../adr/0007-transactional-outbox.md))

Problem: after a transfer commits we want to notify the user. If we call an email service *inside* the transaction, a slow provider holds DB locks; if we call it *after* commit, a crash in between loses the notification (the **dual-write problem**).

Solution: write the event to `outbox_events` **in the same transaction** as the transfer. A worker polls:

```sql
SELECT * FROM outbox_events
WHERE status = 'pending' AND available_at <= now()
ORDER BY created_at
LIMIT 50
FOR UPDATE SKIP LOCKED;
```

`SKIP LOCKED` lets several workers run in parallel without processing the same event. Failures increment `attempts` and back off exponentially (`available_at = now() + 2^attempts s`); after 10 attempts the event is marked `failed` (a dead letter). Delivery is **at-least-once**, so consumers must be idempotent (keyed by event id).

---

## 7. Consistency & concurrency summary

| Concern | Mechanism |
|---|---|
| Atomic money movement | Single Postgres transaction (READ COMMITTED + explicit row locks) |
| Double spend | `FOR UPDATE` on source account, balance check after lock |
| Deadlocks | Lock rows in sorted id order |
| Retries / double-click | Idempotency keys, response replay |
| Ledger integrity | App check + deferred constraint trigger (sum = 0) + `CHECK (balance >= 0)` for customer accounts |
| Cache drift | `npm run reconcile` compares `balance` with `SUM(entries)` |
| Side effects | Transactional outbox, at-least-once delivery |

Why not SERIALIZABLE isolation? It would also work, but it causes serialization failures that must be retried. With explicit locks on a small, known set of rows, READ COMMITTED is simpler and gives predictable latency.

---

## 8. Security

- **AuthN:** argon2id passwords, short-lived JWT (HS256, `JWT_SECRET` ≥ 32 bytes), rotating refresh tokens.
- **AuthZ:** every account query is filtered by `user_id`; foreign resources return **404**, not 403 (doesn't leak that they exist). Covered by IDOR tests.
- **Input:** Zod validation at the edge of the API *and* in Server Actions; amounts are positive integers within limits.
- **Transport/headers:** HTTPS everywhere (platform-provided), `@fastify/helmet`, CORS closed on the API (only the BFF calls it).
- **Abuse:** `@fastify/rate-limit` on auth endpoints.
- **Secrets:** env vars only, validated at boot with Zod; `.env*` is git-ignored and Claude Code hooks block edits to it.
- **Logging:** pino redacts `authorization`, `cookie`, `password`, tokens.
- **Audit:** `audit_log` row for every security- or money-relevant action.

---

## 9. Observability

- **Logs:** pino JSON with `reqId` (from `x-request-id` or generated); the BFF forwards the request id so a single action can be traced across web → api.
- **Probes:** `/health` (process up) and `/ready` (DB reachable) used by Render and the deploy smoke test.
- **Data checks:** `npm run reconcile` (ledger vs cached balances).
- **Next step (not implemented):** OpenTelemetry traces + metrics (p95 latency, transfer failure rate, outbox lag).

---

## 10. Scaling path

What we'd do, in order, as load grows (each step is triggered by a measured problem, not done up front):

1. **Vertical scale + connection pooling** (PgBouncer / Neon pooler). Cheapest win.
2. **Read replicas** for history/balance reads; writes stay on the primary.
3. **Partition `ledger_entries`** by month (declarative partitioning) once it reaches hundreds of millions of rows; old partitions go to cheaper storage.
4. **Move the outbox worker to its own process/fleet**, then replace polling with CDC (Debezium) → **Kafka/SQS** when several consumers need the events.
5. **Hot-account mitigation**: for accounts with very high contention (e.g. a merchant), split into sub-accounts or batch credits asynchronously.
6. **Extract services along module boundaries** (auth, ledger, transfers). The modular layering inside `apps/api` (only the ledger module writes entries) is what makes this extraction possible later.
7. **Sharding by customer** — only at a scale far beyond this project.

---

## 11. Trade-offs & out of scope

| Decision | We gain | We give up |
|---|---|---|
| Separate API + BFF | Clean domain, multiple clients possible, secure tokens | An extra network hop, two deployables |
| Pessimistic locks | Simple, correct, predictable | Throughput on a single hot account |
| Cached balance column | O(1) balance reads | Must be updated atomically and reconciled |
| Outbox polling | No broker to run | Up to ~1 s delivery latency, DB polling load |
| Free-tier hosting | $0 | Cold starts (~30–60 s) on the API, no SLA |

Not built: multi-currency, real payment rails, KYC/AML, statements, admin tools, MFA, OpenTelemetry. Each would be a new ADR.
