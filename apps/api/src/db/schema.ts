/**
 * Database schema — single source of truth for tables (Drizzle).
 * After editing, run `npm run db:generate -- --name <change>` (see the db-migration skill).
 *
 * Conventions:
 * - Money: `bigint` minor units, mapped to TS `bigint` (mode: 'bigint').
 * - Timestamps: timestamptz with millisecond precision (matches JS Date → safe keyset cursors).
 */
import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

const createdAt = () =>
  timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow()
const money = (name: string) => bigint(name, { mode: 'bigint' })

export const accountType = pgEnum('account_type', ['checking', 'savings', 'system'])
export const accountStatus = pgEnum('account_status', ['active', 'closed'])
export const transactionKind = pgEnum('transaction_kind', ['deposit', 'transfer'])
export const transferStatus = pgEnum('transfer_status', ['completed'])
export const outboxStatus = pgEnum('outbox_status', ['pending', 'processed', 'failed'])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  createdAt: createdAt(),
})

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    /** All tokens produced by rotating one login share a family; reuse revokes the family. */
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true, precision: 3 }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, precision: 3 }),
    /** Why it was revoked: 'rotated' tokens get a short grace period for concurrent requests. */
    revokedReason: text('revoked_reason'),
    createdAt: createdAt(),
  },
  (t) => [index('refresh_tokens_family_idx').on(t.familyId)],
)

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** null for system accounts (e.g. external funding source). */
    userId: uuid('user_id').references(() => users.id),
    number: text('number').notNull().unique(),
    type: accountType('type').notNull(),
    currency: text('currency').notNull().default('USD'),
    status: accountStatus('status').notNull().default('active'),
    /** Cached SUM(ledger_entries.amount). Only the ledger module may change it. */
    balance: money('balance')
      .notNull()
      .default(sql`0`),
    /** Stable identifier for system accounts, e.g. 'external-funding'. */
    systemCode: text('system_code').unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index('accounts_user_idx').on(t.userId),
    check('customer_balance_non_negative', sql`${t.type} = 'system' OR ${t.balance} >= 0`),
    check('system_accounts_have_no_owner', sql`(${t.type} = 'system') = (${t.userId} IS NULL)`),
  ],
)

export const ledgerTransactions = pgTable('ledger_transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: transactionKind('kind').notNull(),
  description: text('description').notNull(),
  createdAt: createdAt(),
})

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => ledgerTransactions.id),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    /** Signed amount in minor units: negative = debit (money out), positive = credit. */
    amount: money('amount').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('ledger_entries_account_created_idx').on(t.accountId, t.createdAt, t.id),
    index('ledger_entries_transaction_idx').on(t.transactionId),
    check('ledger_entry_amount_non_zero', sql`${t.amount} <> 0`),
  ],
)

export const transfers = pgTable(
  'transfers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromAccountId: uuid('from_account_id')
      .notNull()
      .references(() => accounts.id),
    toAccountId: uuid('to_account_id')
      .notNull()
      .references(() => accounts.id),
    amount: money('amount').notNull(),
    status: transferStatus('status').notNull(),
    description: text('description').notNull().default(''),
    ledgerTransactionId: uuid('ledger_transaction_id')
      .notNull()
      .unique()
      .references(() => ledgerTransactions.id),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('transfers_created_by_idx').on(t.createdBy),
    check('transfer_amount_positive', sql`${t.amount} > 0`),
    check('transfer_different_accounts', sql`${t.fromAccountId} <> ${t.toAccountId}`),
  ],
)

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    key: text('key').notNull(),
    /** SHA-256 of method + path + canonical body; same key with a different request is rejected. */
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true, precision: 3 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.key] }),
    index('idempotency_expires_idx').on(t.expiresAt),
  ],
)

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    status: outboxStatus('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    availableAt: timestamp('available_at', { withTimezone: true, precision: 3 })
      .notNull()
      .defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true, precision: 3 }),
    createdAt: createdAt(),
  },
  (t) => [index('outbox_pending_idx').on(t.status, t.availableAt)],
)

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    metadata: jsonb('metadata').notNull().default({}),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_actor_idx').on(t.actorId, t.createdAt)],
)
