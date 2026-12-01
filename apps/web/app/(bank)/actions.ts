'use server'

import {
  AccountType,
  CreateDepositRequest,
  CreateTransferRequest,
  parseMoneyInput,
} from '@bank/contracts'
import { redirect } from 'next/navigation'
import type { FormState } from '@/components/form-state'
import { api, problemMessage, type ApiResult } from '@/lib/api'
import { clearSession, requireToken, sessionExpired } from '@/lib/session'

// Every action re-checks auth: Server Actions are public HTTP endpoints.

function failure(
  res: Extract<ApiResult<unknown>, { ok: false }>,
  values?: Record<string, string>,
): FormState {
  if (res.status === 401) sessionExpired()
  const fieldErrors = res.problem.errors
    ? Object.fromEntries(res.problem.errors.map((e) => [e.path.replace(/^body\./, ''), e.message]))
    : undefined
  return { error: problemMessage(res.problem), fieldErrors, values }
}

function amountFrom(formData: FormData): { minor?: string; error?: string } {
  const minor = parseMoneyInput(String(formData.get('amount') ?? ''))
  if (minor === null || minor <= 0n) return { error: 'Enter an amount like 25 or 25.50' }
  return { minor: minor.toString() }
}

export async function logoutAction() {
  await clearSession()
  redirect('/login')
}

export async function openAccountAction(formData: FormData) {
  const token = await requireToken()
  const type = AccountType.parse(formData.get('type'))
  const res = await api.openAccount(token, type)
  if (!res.ok) {
    if (res.status === 401) sessionExpired()
    throw new Error(problemMessage(res.problem))
  }
  redirect(`/accounts/${res.data.id}?notice=opened`)
}

export async function depositAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = await requireToken()
  const values = {
    amount: String(formData.get('amount') ?? ''),
    accountId: String(formData.get('accountId') ?? ''),
  }
  const amount = amountFrom(formData)
  if (amount.error) return { fieldErrors: { amount: amount.error }, values }

  const parsed = CreateDepositRequest.safeParse({
    accountId: values.accountId,
    amount: amount.minor,
  })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values }

  // The key was generated when the form rendered: a double submit or retry is a no-op.
  const res = await api.deposit(token, parsed.data, String(formData.get('idempotencyKey')))
  if (!res.ok) return failure(res, values)
  redirect(`/accounts/${res.data.accountId}?notice=deposit`)
}

export async function transferAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = await requireToken()
  const values = {
    fromAccountId: String(formData.get('fromAccountId') ?? ''),
    toAccountNumber: String(formData.get('toAccountNumber') ?? '').replace(/\s/g, ''),
    amount: String(formData.get('amount') ?? ''),
    description: String(formData.get('description') ?? ''),
  }
  const amount = amountFrom(formData)
  if (amount.error) return { fieldErrors: { amount: amount.error }, values }

  const parsed = CreateTransferRequest.safeParse({
    ...values,
    amount: amount.minor,
    description: values.description || undefined,
  })
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(
      parsed.error.issues.map((i) => [String(i.path[0]), i.message]),
    )
    return { fieldErrors, values }
  }

  const res = await api.transfer(token, parsed.data, String(formData.get('idempotencyKey')))
  if (!res.ok) return failure(res, values)
  redirect(`/accounts/${res.data.fromAccountId}?notice=transfer`)
}
