import 'server-only'
import { api, problemMessage, type ApiResult } from '@/lib/api'
import { sessionExpired } from '@/lib/session'
import { notFound } from 'next/navigation'

/** Unwrap an API result in a Server Component: 401 → login, 404 → not-found, else throw to error.tsx. */
export function unwrap<T>(res: ApiResult<T>): T {
  if (res.ok) return res.data
  if (res.status === 401) sessionExpired()
  if (res.status === 404) notFound()
  throw new Error(problemMessage(res.problem))
}

export { api }
