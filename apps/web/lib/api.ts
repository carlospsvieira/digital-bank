import 'server-only'
import { randomUUID } from 'node:crypto'
import type {
  Account,
  CreateDepositRequest,
  CreateTransferRequest,
  Deposit,
  LoginRequest,
  Problem,
  RegisterRequest,
  TokenPair,
  TransactionsPage,
  Transfer,
  User,
} from '@bank/contracts'
import { headers } from 'next/headers'
import { apiUrl } from './auth-cookies'

/**
 * Typed client for apps/api. Server-only (BFF): the browser never talks to the API and
 * never sees tokens. Returns a result instead of throwing so callers handle `Problem`s.
 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; problem: Problem }

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; token?: string; idempotencyKey?: string } = {},
): Promise<ApiResult<T>> {
  const h = new Headers({ accept: 'application/json' })
  if (init.body !== undefined) h.set('content-type', 'application/json')
  if (init.token) h.set('authorization', `Bearer ${init.token}`)
  if (init.idempotencyKey) h.set('idempotency-key', init.idempotencyKey)
  // Propagate a request id so one user action can be traced across web → api logs.
  h.set('x-request-id', (await headers()).get('x-request-id') ?? randomUUID())

  let res: Response
  try {
    res = await fetch(`${apiUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers: h,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    })
  } catch {
    return {
      ok: false,
      status: 503,
      problem: {
        type: 'about:blank',
        title: 'The bank API is unavailable. It may be waking up — try again in a moment.',
        status: 503,
        code: 'internal_error',
      },
    }
  }

  if (res.status === 204) return { ok: true, data: undefined as T }
  const json = await res.json().catch(() => null)
  if (res.ok) return { ok: true, data: json as T }
  return {
    ok: false,
    status: res.status,
    problem: (json as Problem) ?? {
      type: 'about:blank',
      title: res.statusText,
      status: res.status,
      code: 'internal_error',
    },
  }
}

export const api = {
  register: (body: RegisterRequest) =>
    request<{ user: User; tokens: TokenPair }>('/v1/auth/register', { method: 'POST', body }),
  login: (body: LoginRequest) => request<TokenPair>('/v1/auth/login', { method: 'POST', body }),
  refresh: (refreshToken: string) =>
    request<TokenPair>('/v1/auth/refresh', { method: 'POST', body: { refreshToken } }),
  logout: (refreshToken: string) =>
    request<void>('/v1/auth/logout', { method: 'POST', body: { refreshToken } }),
  me: (token: string) => request<User>('/v1/me', { token }),

  listAccounts: (token: string) => request<{ items: Account[] }>('/v1/accounts', { token }),
  getAccount: (token: string, id: string) =>
    request<Account>(`/v1/accounts/${encodeURIComponent(id)}`, { token }),
  openAccount: (token: string, type: Account['type']) =>
    request<Account>('/v1/accounts', { method: 'POST', body: { type }, token }),
  listTransactions: (token: string, id: string, cursor?: string) =>
    request<TransactionsPage>(
      `/v1/accounts/${encodeURIComponent(id)}/transactions?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      { token },
    ),

  deposit: (token: string, body: CreateDepositRequest, idempotencyKey: string) =>
    request<Deposit>('/v1/deposits', { method: 'POST', body, token, idempotencyKey }),
  transfer: (token: string, body: CreateTransferRequest, idempotencyKey: string) =>
    request<Transfer>('/v1/transfers', { method: 'POST', body, token, idempotencyKey }),
}

/** Human-friendly message for a failed call. */
export function problemMessage(problem: Problem): string {
  return problem.detail ?? problem.title
}
