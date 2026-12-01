// Shared by proxy.ts and lib/session.ts. No secrets here — just cookie names and options.
import type { TokenPair } from '@bank/contracts'

export const ACCESS_COOKIE = 'db_access'
export const REFRESH_COOKIE = 'db_refresh'
const REFRESH_MAX_AGE = 60 * 60 * 24 * 7

/** httpOnly: unreachable from browser JS (XSS can't steal tokens). SameSite=Lax: CSRF mitigation. */
export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE
      ? process.env.COOKIE_SECURE === 'true'
      : process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  }
}

export function sessionCookies(tokens: TokenPair) {
  return [
    { name: ACCESS_COOKIE, value: tokens.accessToken, options: cookieOptions(tokens.expiresIn) },
    { name: REFRESH_COOKIE, value: tokens.refreshToken, options: cookieOptions(REFRESH_MAX_AGE) },
  ]
}

/**
 * Read the `exp` claim WITHOUT verifying the signature. Only used for an optimistic
 * "is it about to expire?" check — the API verifies every token for real.
 */
export function accessTokenExpiresSoon(token: string | undefined, skewSeconds = 30): boolean {
  if (!token) return true
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { exp?: number }
    return !payload.exp || payload.exp * 1000 <= Date.now() + skewSeconds * 1000
  } catch {
    return true
  }
}

export const apiUrl = () => process.env.API_URL ?? 'http://localhost:4000'
