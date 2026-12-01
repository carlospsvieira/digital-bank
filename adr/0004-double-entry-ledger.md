# ADR-0004: Double-Entry Ledger with Integer Minor Units

* **Status:** Accepted
* **Date:** 2026-12-01
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
A naive design stores a `balance` column and does `UPDATE balance = balance - x`. That gives no history, no audit, and no way to prove money wasn't created or lost. Floating-point numbers can't represent cents exactly (`0.1 + 0.2 !== 0.3`).

## Decision
* Every money movement is a `ledger_transaction` with ≥ 2 `ledger_entries` whose signed amounts **sum to zero**.
* Amounts are stored as **`bigint` minor units** (cents) and handled as `bigint` in TypeScript; on the wire they're integer strings.
* The ledger is **append-only**; corrections are reversing transactions.
* `accounts.balance` is a cache of `SUM(entries)`, updated in the same DB transaction and checked by `npm run reconcile`.
* Only the `ledger` module in `apps/api` may insert entries or change balances.
* Deposits come from a system account (`external-funding`) that's allowed to go negative.

## Alternatives Considered

### Alternative 1: Balance column only
* **Pros:** Simplest possible.
* **Cons:** No audit trail; bugs silently create or destroy money.

### Alternative 2: Balances computed only from entries (no cache)
* **Pros:** Single source of truth.
* **Cons:** `SUM` over a growing table on every read and every transfer check; needs snapshots at scale anyway.

### Alternative 3: Decimal/numeric amounts
* **Pros:** Human-readable in SQL.
* **Cons:** JS has no native decimal; `bigint` cents is exact and fast.

## Consequences

### Positive (Pros)
* Invariants can be proven: global sum is 0, every balance can be derived.
* A full audit history comes for free.

### Negative / Neutral (Cons & Technical Debt)
* Two writes per movement plus the cache update; must be atomic.
* Developers must remember to use `bigint` (enforced by contract schemas and the `money-movement-checklist` skill).

## Compliance & Validation
* A deferred constraint trigger rejects unbalanced transactions; `CHECK` forbids negative customer balances.
* Integration tests assert `SUM(ledger_entries.amount) = 0` after every money-moving test; reconcile script in the runbook.
