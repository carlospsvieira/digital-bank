import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { TokenPair } from '@bank/contracts'
import { api } from './api'
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookies } from './auth-cookies'

/** Store tokens in httpOnly cookies. Only callable from Server Actions / Route Handlers. */
export async function setSession(tokens: TokenPair) {
  const store = await cookies()
  for (const c of sessionCookies(tokens)) store.set(c.name, c.value, c.options)
}

export async function clearSession() {
  const store = await cookies()
  const refreshToken = store.get(REFRESH_COOKIE)?.value
  if (refreshToken) await api.logout(refreshToken)
  store.delete(ACCESS_COOKIE)
  store.delete(REFRESH_COOKIE)
}

/**
 * The real auth check for pages and actions (proxy.ts is only an optimistic redirect).
 * Proxy refreshes expired access tokens before rendering, so here we just need a token;
 * the API still verifies it on every call.
 */
export async function requireToken(): Promise<string> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value
  if (!token) redirect('/login')
  return token
}

/** Call when the API answers 401 mid-session (e.g. token revoked). */
export function sessionExpired(): never {
  redirect('/login?expired=1')
}
