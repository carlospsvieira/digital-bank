---
name: db-migration
description: Safely change the Postgres schema in apps/api with Drizzle — edit schema.ts, generate a migration, review the SQL for safety (expand/contract), apply it, update seed/tests. Use for any table, column, index, constraint or trigger change.
---

# Database migration workflow

## Rules

- Migrations in `apps/api/drizzle/` are **append-only**. Once committed, never edit them (a hook blocks it). Fix mistakes with a new migration.
- Never use Drizzle's `push` command (blocked by a hook) — it skips migration history.
- Production runs migrations _before_ the new API version starts (see `.github/workflows/deploy.yml`), so **the old code must keep working against the new schema.**

## Steps

1. Edit `apps/api/src/db/schema.ts`.
2. Generate: `npm run db:generate -- --name <snake_case_description>`
   - For triggers/functions/raw constraints: `npm run db:generate -- --custom --name <name>` and write the SQL by hand.
3. **Review the generated SQL** against the checklist below. Edit the new (still uncommitted) file if needed.
4. Apply locally: `npm run db:migrate`. Tests migrate their own database automatically.
5. Update `apps/api/scripts/seed.ts` if the new column needs data; update contracts/DTOs if it's exposed.
6. Run `npx turbo run test --filter=@bank/api`.

## Safety checklist (expand/contract)

| Change                   | Safe approach                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Add column               | Nullable or with a `DEFAULT`. `NOT NULL` without a default breaks existing rows.                          |
| Rename column/table      | Don't rename in one step: add new → dual-write → backfill → switch reads → drop old in a later release.   |
| Drop column              | First release: stop using it in code. Next release: drop it.                                              |
| Change type              | Add a new column, backfill, switch.                                                                       |
| Add index on a big table | `CREATE INDEX CONCURRENTLY` (custom migration; can't run inside a transaction).                           |
| Money columns            | Always `bigint` (minor units). Never `numeric`/`real`.                                                    |
| Ledger tables            | Never `UPDATE`/`DELETE` existing `ledger_entries` in a migration.                                         |

Report to the user: the SQL, which checklist items applied, and whether the change is backwards compatible.
