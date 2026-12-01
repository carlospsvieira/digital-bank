'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { registerAction } from '../actions'
import { SubmitButton } from '@/components/submit-button'
import { Alert, Field } from '@/components/ui'

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, undefined)
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state?.error && <Alert>{state.error}</Alert>}
      <Field
        label="Full name"
        name="name"
        autoComplete="name"
        required
        defaultValue={state?.values?.name}
        error={state?.fieldErrors?.name}
      />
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
        autoComplete="new-password"
        required
        hint="At least 8 characters."
        error={state?.fieldErrors?.password}
      />
      <SubmitButton pendingText="Creating account…">Create account</SubmitButton>
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        Already a customer?{' '}
        <Link href="/login" className="font-medium text-emerald-700 underline">
          Sign in
        </Link>
      </p>
    </form>
  )
}
