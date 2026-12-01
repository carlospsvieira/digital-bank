import { randomUUID } from 'node:crypto'
import { count, eq } from 'drizzle-orm'
import { expect, it } from 'vitest'
import {
  balanceOf,
  bearer,
  deposit,
  describeDb,
  expectLedgerBalanced,
  registerUser,
  transfer,
  useTestApp,
} from '../../../test/helpers'
import { auditLog, outboxEvents, transfers } from '../../db/schema'

describeDb('deposits', () => {
  const ctx = useTestApp()

  it('credits the account and debits the external funding account', async () => {
    const { token, account } = await registerUser(ctx.app)
    const res = await deposit(ctx.app, token, account.id, '12550')
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ accountId: account.id, amount: '12550' })
    expect(await balanceOf(ctx.app, token, account.id)).toBe(12550n)
    await expectLedgerBalanced(ctx.db)
  })

  it('requires an Idempotency-Key', async () => {
    const { token, account } = await registerUser(ctx.app)
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/deposits',
      headers: bearer(token),
      payload: { accountId: account.id, amount: '100' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('idempotency_key_required')
  })

  it.each(['0', '-5', '1.50', '100000001', 'abc'])('rejects invalid amount %s', async (amount) => {
    const { token, account } = await registerUser(ctx.app)
    expect((await deposit(ctx.app, token, account.id, amount)).statusCode).toBe(400)
  })

  it("can't deposit into someone else's account", async () => {
    const alice = await registerUser(ctx.app)
    const bob = await registerUser(ctx.app)
    expect((await deposit(ctx.app, bob.token, alice.account.id, '100')).statusCode).toBe(404)
  })
})

describeDb('transfers', () => {
  const ctx = useTestApp()

  async function fundedPair(amount = '10000') {
    const alice = await registerUser(ctx.app)
    const bob = await registerUser(ctx.app)
    await deposit(ctx.app, alice.token, alice.account.id, amount)
    return { alice, bob }
  }

  it('moves money between customers and records transfer, event and audit', async () => {
    const { alice, bob } = await fundedPair()
    const res = await transfer(ctx.app, alice.token, {
      fromAccountId: alice.account.id,
      toAccountNumber: bob.account.number,
      amount: '2500',
      description: 'Dinner',
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body).toMatchObject({
      amount: '2500',
      status: 'completed',
      toAccountNumber: bob.account.number,
      description: 'Dinner',
    })

    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(7500n)
    expect(await balanceOf(ctx.app, bob.token, bob.account.id)).toBe(2500n)

    const fetched = await ctx.app.inject({
      method: 'GET',
      url: `/v1/transfers/${body.id}`,
      headers: bearer(alice.token),
    })
    expect(fetched.json()).toEqual(body)
    // The recipient can't read the sender's transfer record.
    expect(
      (
        await ctx.app.inject({
          method: 'GET',
          url: `/v1/transfers/${body.id}`,
          headers: bearer(bob.token),
        })
      ).statusCode,
    ).toBe(404)

    const [events] = await ctx.db
      .select({ n: count() })
      .from(outboxEvents)
      .where(eq(outboxEvents.type, 'transfer.completed'))
    expect(events!.n).toBe(1)
    const [audits] = await ctx.db
      .select({ n: count() })
      .from(auditLog)
      .where(eq(auditLog.action, 'transfer.created'))
    expect(audits!.n).toBe(1)
    await expectLedgerBalanced(ctx.db)
  })

  it('transfers between own accounts', async () => {
    const { alice } = await fundedPair()
    const savings = await ctx.app.inject({
      method: 'POST',
      url: '/v1/accounts',
      headers: bearer(alice.token),
      payload: { type: 'savings' },
    })
    const res = await transfer(ctx.app, alice.token, {
      fromAccountId: alice.account.id,
      toAccountNumber: savings.json().number,
      amount: '1000',
    })
    expect(res.statusCode).toBe(201)
    expect(await balanceOf(ctx.app, alice.token, savings.json().id)).toBe(1000n)
    await expectLedgerBalanced(ctx.db)
  })

  it('rejects insufficient funds and leaves balances untouched', async () => {
    const { alice, bob } = await fundedPair('1000')
    const res = await transfer(ctx.app, alice.token, {
      fromAccountId: alice.account.id,
      toAccountNumber: bob.account.number,
      amount: '1001',
    })
    expect(res.statusCode).toBe(422)
    expect(res.json().code).toBe('insufficient_funds')
    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(1000n)
    expect(await ctx.db.select().from(transfers)).toHaveLength(0)
    await expectLedgerBalanced(ctx.db)
  })

  it('rejects same-account, unknown destination, system account and foreign source', async () => {
    const { alice, bob } = await fundedPair()
    const base = { fromAccountId: alice.account.id, amount: '100' }
    expect(
      (
        await transfer(ctx.app, alice.token, { ...base, toAccountNumber: alice.account.number })
      ).json().code,
    ).toBe('same_account')
    expect(
      (await transfer(ctx.app, alice.token, { ...base, toAccountNumber: '9999999999' })).statusCode,
    ).toBe(404)
    expect(
      (await transfer(ctx.app, alice.token, { ...base, toAccountNumber: '0000000001' })).statusCode,
    ).toBe(404)
    // Bob tries to pull money from Alice's account.
    expect(
      (await transfer(ctx.app, bob.token, { ...base, toAccountNumber: bob.account.number }))
        .statusCode,
    ).toBe(404)
    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(10000n)
    await expectLedgerBalanced(ctx.db)
  })

  it('is idempotent: a retried request replays the response and moves money once', async () => {
    const { alice, bob } = await fundedPair()
    const key = randomUUID()
    const body = {
      fromAccountId: alice.account.id,
      toAccountNumber: bob.account.number,
      amount: '3000',
    }

    const first = await transfer(ctx.app, alice.token, body, key)
    const retry = await transfer(ctx.app, alice.token, body, key)
    expect(first.statusCode).toBe(201)
    expect(retry.statusCode).toBe(201)
    expect(retry.headers['idempotent-replayed']).toBe('true')
    expect(retry.json()).toEqual(first.json())
    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(7000n)

    // Same key, different request → refused.
    const reused = await transfer(ctx.app, alice.token, { ...body, amount: '1' }, key)
    expect(reused.statusCode).toBe(422)
    expect(reused.json().code).toBe('idempotency_key_reused')
    await expectLedgerBalanced(ctx.db)
  })

  it('handles concurrent duplicate submissions (double-click) exactly once', async () => {
    const { alice, bob } = await fundedPair()
    const key = randomUUID()
    const body = {
      fromAccountId: alice.account.id,
      toAccountNumber: bob.account.number,
      amount: '1000',
    }
    const results = await Promise.all(
      Array.from({ length: 5 }, () => transfer(ctx.app, alice.token, body, key)),
    )
    expect(results.map((r) => r.statusCode)).toEqual([201, 201, 201, 201, 201])
    expect(new Set(results.map((r) => r.json().id)).size).toBe(1)
    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(9000n)
    await expectLedgerBalanced(ctx.db)
  })

  it('never overdraws under concurrency: 50 parallel transfers against a balance for 20', async () => {
    const { alice, bob } = await fundedPair('2000') // enough for exactly 20 transfers of 100
    const results = await Promise.all(
      Array.from({ length: 50 }, () =>
        transfer(ctx.app, alice.token, {
          fromAccountId: alice.account.id,
          toAccountNumber: bob.account.number,
          amount: '100',
        }),
      ),
    )
    const statuses = results.map((r) => r.statusCode)
    expect(statuses.filter((s) => s === 201)).toHaveLength(20)
    expect(statuses.filter((s) => s === 422)).toHaveLength(30)
    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(0n)
    expect(await balanceOf(ctx.app, bob.token, bob.account.id)).toBe(2000n)
    await expectLedgerBalanced(ctx.db)
  })

  it('does not deadlock on opposite-direction concurrent transfers (A→B and B→A)', async () => {
    const alice = await registerUser(ctx.app)
    const bob = await registerUser(ctx.app)
    await deposit(ctx.app, alice.token, alice.account.id, '5000')
    await deposit(ctx.app, bob.token, bob.account.id, '5000')
    const ab = {
      fromAccountId: alice.account.id,
      toAccountNumber: bob.account.number,
      amount: '10',
    }
    const ba = {
      fromAccountId: bob.account.id,
      toAccountNumber: alice.account.number,
      amount: '10',
    }
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        i % 2 ? transfer(ctx.app, alice.token, ab) : transfer(ctx.app, bob.token, ba),
      ),
    )
    expect(results.every((r) => r.statusCode === 201)).toBe(true)
    expect(await balanceOf(ctx.app, alice.token, alice.account.id)).toBe(5000n)
    await expectLedgerBalanced(ctx.db)
  })
})
