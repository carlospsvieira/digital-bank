import { describe, expect, test } from 'vitest'
import { accessTokenExpiresSoon, cookieOptions } from '../lib/auth-cookies'

const jwtWithExp = (exp: number) =>
  ['e30', Buffer.from(JSON.stringify({ sub: 'u', exp })).toString('base64url'), 'sig'].join('.')

describe('accessTokenExpiresSoon', () => {
  const now = Math.floor(Date.now() / 1000)
  test('fresh token is valid', () =>
    expect(accessTokenExpiresSoon(jwtWithExp(now + 600))).toBe(false))
  test('token inside the skew window needs refresh', () =>
    expect(accessTokenExpiresSoon(jwtWithExp(now + 10))).toBe(true))
  test('missing or garbage token needs refresh', () => {
    expect(accessTokenExpiresSoon(undefined)).toBe(true)
    expect(accessTokenExpiresSoon('not-a-jwt')).toBe(true)
  })
})

test('session cookies are httpOnly and SameSite=Lax', () => {
  expect(cookieOptions(60)).toMatchObject({
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60,
  })
})
