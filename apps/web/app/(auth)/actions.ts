'use server'

import { LoginRequest, RegisterRequest } from '@bank/contracts'
import { redirect } from 'next/navigation'
import type { FormState } from '@/components/form-state'
import { api, problemMessage } from '@/lib/api'
import { setSession } from '@/lib/session'

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  return Object.fromEntries(issues.map((i) => [String(i.path[0]), i.message]))
}

/** Only allow same-site relative redirects (prevents open-redirect via ?next=). */
function safeNext(next: FormDataEntryValue | null) {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//')
    ? next
    : '/dashboard'
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: String(formData.get('email') ?? '') }
  const parsed = LoginRequest.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const res = await api.login(parsed.data)
  if (!res.ok) return { error: problemMessage(res.problem), values }

  await setSession(res.data)
  redirect(safeNext(formData.get('next')))
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    name: String(formData.get('name') ?? ''),
    email: String(formData.get('email') ?? ''),
  }
  const parsed = RegisterRequest.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
  })
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const res = await api.register(parsed.data)
  if (!res.ok) return { error: problemMessage(res.problem), values }

  await setSession(res.data.tokens)
  redirect('/dashboard?welcome=1')
}
