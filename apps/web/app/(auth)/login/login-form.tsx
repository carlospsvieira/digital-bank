'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { loginAction } from '../actions'
import { SubmitButton } from '@/components/submit-button'
import { Alert, Field } from '@/components/ui'

export function LoginForm({ next, expired }: { next?: string; expired?: boolean }) {
  const [state, action] = useActionState(loginAction, undefined)
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {expired && !state && <Alert tone="success">Your session ended. Please sign in again.</Alert>}
      {state?.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="next" value={next ?? ''} />
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state?.values?.email}
        error={state?.fieldErrors?.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state?.fieldErrors?.password}
      />
      <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        New here?{' '}
        <Link href="/register" className="font-medium text-emerald-700 underline">
          Open an account
        </Link>
      </p>
    </form>
  )
}
