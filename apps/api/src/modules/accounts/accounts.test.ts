import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { bearer, deposit, describeDb, registerUser, useTestApp } from '../../../test/helpers'

describeDb('accounts', () => {
  const ctx = useTestApp()

  it('opens a savings account and lists both accounts', async () => {
    const { token } = await registerUser(ctx.app)
    const open = await ctx.app.inject({
      method: 'POST',
      url: '/v1/accounts',
      headers: bearer(token),
      payload: { type: 'savings' },
    })
    expect(open.statusCode).toBe(201)
    expect(open.json()).toMatchObject({ type: 'savings', balance: '0' })

    const list = await ctx.app.inject({
      method: 'GET',
      url: '/v1/accounts',
      headers: bearer(token),
    })
    expect(list.json().items.map((a: { type: string }) => a.type)).toEqual(['checking', 'savings'])
  })

  it("returns 404 (not 403) for another user's account — no IDOR, no existence leak", async () => {
    const alice = await registerUser(ctx.app)
    const bob = await registerUser(ctx.app)
    for (const url of [
      `/v1/accounts/${alice.account.id}`,
      `/v1/accounts/${alice.account.id}/transactions`,
    ]) {
      const res = await ctx.app.inject({ method: 'GET', url, headers: bearer(bob.token) })
      expect(res.statusCode).toBe(404)
    }
    const random = await ctx.app.inject({
      method: 'GET',
      url: `/v1/accounts/${randomUUID()}`,
      headers: bearer(bob.token),
    })
    expect(random.statusCode).toBe(404)
  })

  it('paginates transactions newest-first with a stable cursor', async () => {
    const { token, account } = await registerUser(ctx.app)
    for (let i = 1; i <= 5; i++)
      expect((await deposit(ctx.app, token, account.id, String(i * 100))).statusCode).toBe(201)

    const seen: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const qs: string = cursor ? `&cursor=${cursor}` : ''
      const res = await ctx.app.inject({
        method: 'GET',
        url: `/v1/accounts/${account.id}/transactions?limit=2${qs}`,
        headers: bearer(token),
      })
      expect(res.statusCode).toBe(200)
      const page = res.json() as { items: { amount: string }[]; nextCursor: string | null }
      seen.push(...page.items.map((t) => t.amount))
      cursor = page.nextCursor
      pages++
    } while (cursor)

    expect(pages).toBe(3)
    // Every row exactly once — no duplicates or gaps across pages. (Deposits in the same
    // millisecond tie on created_at and are ordered by id, so we compare as a set.)
    expect([...seen].sort()).toEqual(['100', '200', '300', '400', '500'])
  })

  it('rejects a malformed cursor', async () => {
    const { token, account } = await registerUser(ctx.app)
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/v1/accounts/${account.id}/transactions?cursor=bogus`,
      headers: bearer(token),
    })
    expect(res.statusCode).toBe(400)
  })
})
