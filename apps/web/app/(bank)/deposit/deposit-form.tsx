'use client'

import type { Account } from '@bank/contracts'
import { formatMoney } from '@bank/contracts'
import { useActionState } from 'react'
import { depositAction } from '../actions'
import { SubmitButton } from '@/components/submit-button'
import { Alert, Field, Select } from '@/components/ui'

export function DepositForm({
  accounts,
  defaultAccountId,
  idempotencyKey,
}: {
  accounts: Account[]
  defaultAccountId?: string
  idempotencyKey: string
}) {
  const [state, action] = useActionState(depositAction, undefined)
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state?.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <Select
        label="To account"
        name="accountId"
        defaultValue={state?.values?.accountId ?? defaultAccountId}
      >
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.type} •••• {a.number.slice(-4)} — {formatMoney(a.balance)}
          </option>
        ))}
      </Select>
      <Field
        label="Amount (USD)"
        name="amount"
        inputMode="decimal"
        placeholder="100.00"
        required
        defaultValue={state?.values?.amount}
        error={state?.fieldErrors?.amount}
      />
      <SubmitButton pendingText="Depositing…">Deposit</SubmitButton>
    </form>
  )
}
