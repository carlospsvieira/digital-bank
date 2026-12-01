import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { describeDb, expectLedgerBalanced, registerUser, useTestApp } from '../../../test/helpers'
import { accounts } from '../../db/schema'
import { assertBalanced, netByAccount, postTransaction } from './service'

describe('assertBalanced (unit)', () => {
  const a = randomUUID()
  const b = randomUUID()

  it('accepts lines that sum to zero', () => {
    expect(() =>
      assertBalanced([
        { accountId: a, amount: -500n },
        { accountId: b, amount: 500n },
      ]),
    ).not.toThrow()
  })
  it('rejects unbalanced, single-line and zero lines', () => {
    expect(() =>
      assertBalanced([
        { accountId: a, amount: -500n },
        { accountId: b, amount: 499n },
      ]),
    ).toThrow(/unbalanced/)
    expect(() => assertBalanced([{ accountId: a, amount: 0n }])).toThrow()
    expect(() =>
      assertBalanced([
        { accountId: a, amount: 0n },
        { accountId: b, amount: 0n },
      ]),
    ).toThrow(/non-zero/)
  })
  it('nets multiple lines per account', () => {
    const net = netByAccount([
      { accountId: a, amount: -100n },
      { accountId: a, amount: -50n },
      { accountId: b, amount: 150n },
    ])
    expect(net.get(a)).toBe(-150n)
    expect(net.get(b)).toBe(150n)
  })
})

describeDb('ledger database invariants (defence in depth)', () => {
  const ctx = useTestApp()

  it('the DB rejects an unbalanced transaction even if app code is bypassed', async () => {
    const { account } = await registerUser(ctx.app)
    await expect(
      ctx.db.transaction(async (tx) => {
        const [t] = await tx
          .execute<{ id: string }>(
            sql`INSERT INTO ledger_transactions (kind, description) VALUES ('deposit', 'bad') RETURNING id`,
          )
          .then((r) => r.rows)
        await tx.execute(
          sql`INSERT INTO ledger_entries (transaction_id, account_id, amount) VALUES (${t!.id}, ${account.id}, 100)`,
        )
      }),
    ).rejects.toThrow()
    await expectLedgerBalanced(ctx.db)
  })

  it('the ledger is append-only', async () => {
    const { account } = await registerUser(ctx.app)
    const funding = await ctx.db.query.accounts.findFirst({
      where: (a, { eq }) => eq(a.systemCode, 'external-funding'),
    })
    await ctx.db.transaction((tx) =>
      postTransaction(tx, {
        kind: 'deposit',
        description: 'x',
        lines: [
          { accountId: funding!.id, amount: -100n },
          { accountId: account.id, amount: 100n },
        ],
      }),
    )
    await expect(
      ctx.db.execute(sql`UPDATE ledger_entries SET amount = amount * 2`),
    ).rejects.toThrow()
    await expect(ctx.db.execute(sql`DELETE FROM ledger_entries`)).rejects.toThrow()
    await expectLedgerBalanced(ctx.db)
  })

  it('the DB forbids negative customer balances', async () => {
    const { account } = await registerUser(ctx.app)
    await expect(
      ctx.db
        .update(accounts)
        .set({ balance: -1n })
        .where(sql`id = ${account.id}`),
    ).rejects.toThrow()
  })
})
