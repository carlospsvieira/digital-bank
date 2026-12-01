import { expect, it } from 'vitest'
import { bearer, describeDb, registerUser, useTestApp } from '../../../test/helpers'

describeDb('auth', () => {
  const ctx = useTestApp()

  it('registers a user with a checking account and returns tokens', async () => {
    const { tokens, account } = await registerUser(ctx.app)
    expect(tokens.accessToken).toBeTruthy()
    expect(tokens.refreshToken).toBeTruthy()
    expect(account).toMatchObject({
      type: 'checking',
      balance: '0',
      currency: 'USD',
      status: 'active',
    })
    expect(account.number).toMatch(/^\d{10}$/)
  })

  it('rejects a duplicate email (case-insensitive) with 409', async () => {
    const { email } = await registerUser(ctx.app)
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { name: 'X', email: email.toUpperCase(), password: 'another-password' },
    })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'email_taken' })
  })

  it('validates input and returns problem+json', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { name: '', email: 'nope', password: 'short' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.headers['content-type']).toContain('application/problem+json')
    const body = res.json()
    expect(body.code).toBe('validation_error')
    expect(body.errors.map((e: { path: string }) => e.path)).toEqual(
      expect.arrayContaining(['body.email', 'body.password']),
    )
  })

  it('logs in with correct credentials and rejects wrong ones without revealing which part was wrong', async () => {
    const { email, password } = await registerUser(ctx.app)
    const ok = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email, password },
    })
    expect(ok.statusCode).toBe(200)

    const wrongPassword = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email, password: 'wrong-password' },
    })
    const unknownEmail = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'ghost@test.dev', password },
    })
    expect(wrongPassword.statusCode).toBe(401)
    expect(unknownEmail.statusCode).toBe(401)
    expect(wrongPassword.json().title).toBe(unknownEmail.json().title)
  })

  it('protects /me and accepts a valid access token', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/v1/me' })).statusCode).toBe(401)
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer('garbage') }))
        .statusCode,
    ).toBe(401)
    const { token, email } = await registerUser(ctx.app)
    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) })
    expect(me.statusCode).toBe(200)
    expect(me.json().email).toBe(email)
  })

  it('rotates refresh tokens and revokes the family when an old token is reused', async () => {
    const { tokens } = await registerUser(ctx.app)
    const refresh = (refreshToken: string) =>
      ctx.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken } })

    const first = await refresh(tokens.refreshToken)
    expect(first.statusCode).toBe(200)
    const rotated = first.json().refreshToken
    expect(rotated).not.toBe(tokens.refreshToken)

    // Attacker replays the old token → rejected AND the whole family is revoked.
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401)
    expect((await refresh(rotated)).statusCode).toBe(401)
  })

  it('logout revokes the refresh token', async () => {
    const { tokens } = await registerUser(ctx.app)
    const out = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      payload: { refreshToken: tokens.refreshToken },
    })
    expect(out.statusCode).toBe(204)
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: tokens.refreshToken },
    })
    expect(res.statusCode).toBe(401)
  })
})

describeDb('auth rate limiting', () => {
  const ctx = useTestApp({ authRateLimitMax: 3 })

  it('returns 429 after too many login attempts', async () => {
    const attempt = () =>
      ctx.app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'x@test.dev', password: 'x' },
      })
    const statuses = []
    for (let i = 0; i < 4; i++) statuses.push((await attempt()).statusCode)
    expect(statuses).toEqual([401, 401, 401, 429])
  })
})
