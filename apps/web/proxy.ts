import type { TokenPair } from '@bank/contracts'
import { NextResponse, type NextRequest } from 'next/server'
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessTokenExpiresSoon,
  apiUrl,
  sessionCookies,
} from './lib/auth-cookies'

const PROTECTED = ['/dashboard', '/accounts', '/deposit', '/transfer']
const AUTH_PAGES = ['/login', '/register']

const matches = (path: string, prefixes: string[]) =>
  prefixes.some((p) => path === p || path.startsWith(`${p}/`))

/**
 * Runs before every page render:
 * 1. Transparent session refresh — Server Components can't set cookies, so expiring access
 *    tokens are refreshed here and the new cookies are forwarded to both the render and the browser.
 * 2. Optimistic route protection (cookie presence). Pages still call requireToken().
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  let access = request.cookies.get(ACCESS_COOKIE)?.value
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value
  let refreshed: TokenPair | undefined
  let refreshFailed = false

  if (accessTokenExpiresSoon(access) && refresh) {
    try {
      const res = await fetch(`${apiUrl()}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: refresh }),
        cache: 'no-store',
      })
      if (res.ok) {
        refreshed = (await res.json()) as TokenPair
        access = refreshed.accessToken
      } else {
        refreshFailed = true
      }
    } catch {
      // API unreachable: keep cookies, let the page show an error.
    }
  }

  const loggedIn = !!access && !accessTokenExpiresSoon(access, 0)

  let response: NextResponse
  if (matches(pathname, PROTECTED) && !loggedIn) {
    const url = new URL('/login', request.url)
    url.searchParams.set('next', `${pathname}${search}`)
    response = NextResponse.redirect(url)
  } else if (matches(pathname, AUTH_PAGES) && loggedIn) {
    response = NextResponse.redirect(new URL('/dashboard', request.url))
  } else {
    if (refreshed) for (const c of sessionCookies(refreshed)) request.cookies.set(c.name, c.value)
    response = NextResponse.next({ request: { headers: request.headers } })
  }

  if (refreshed)
    for (const c of sessionCookies(refreshed)) response.cookies.set(c.name, c.value, c.options)
  if (refreshFailed) {
    response.cookies.delete(ACCESS_COOKIE)
    response.cookies.delete(REFRESH_COOKIE)
  }
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)'],
}
