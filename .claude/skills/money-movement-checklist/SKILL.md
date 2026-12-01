---
name: money-movement-checklist
description: Verification checklist for any change touching money — ledger, deposits, transfers, balances, amounts, account status. Run it before declaring such a change done, and include the results in the summary to the user.
---

# Money-movement checklist

Go through each item against the diff (`git diff` + new files). Mark ✅ / ❌ and fix every ❌.

## Representation

- [ ] All amounts are `bigint` in TS and `bigint` in SQL. No `number`, `parseFloat`, `Number(amount)` or `toFixed` on money.
- [ ] Wire format uses `MinorUnits` / `PositiveAmount` from `@bank/contracts`.

## Ledger integrity

- [ ] Money moves only via `postTransaction()` in `apps/api/src/modules/ledger/`. No direct inserts into `ledger_entries` or updates of `accounts.balance` elsewhere (`src/architecture.test.ts` checks this).
- [ ] Entries in each transaction sum to zero.
- [ ] No `UPDATE`/`DELETE` on ledger tables; corrections are reversing transactions.

## Concurrency

- [ ] Everything happens inside one `db.transaction`.
- [ ] Involved accounts are locked `FOR UPDATE` **in sorted id order** _before_ the balance is read.
- [ ] Balance checks happen after locking, not before.
- [ ] No network calls inside the transaction (use the outbox).

## Idempotency & side effects

- [ ] The endpoint requires `Idempotency-Key` and uses `withIdempotency` in the same transaction.
- [ ] A domain event is enqueued to the outbox; consumers are idempotent by event id.
- [ ] An audit log entry is written.

## Authorization

- [ ] Source account ownership is checked (`userId`); foreign accounts → 404.
- [ ] Account status (active) and currency are checked for both sides.

## Tests

- [ ] Happy path, insufficient funds, same account, foreign account, validation.
- [ ] Idempotent replay moves money once; key reuse with a different body → 422.
- [ ] Tests end with `expectLedgerBalanced()`.
- [ ] If locking logic changed: the concurrency test in `payments.test.ts` still passes.

For a second opinion, delegate a review to the `ledger-auditor` subagent.
