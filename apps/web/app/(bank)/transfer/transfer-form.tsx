'use client'

import type { Account } from '@bank/contracts'
import { formatMoney } from '@bank/contracts'
import { useActionState } from 'react'
import { transferAction } from '../actions'
import { SubmitButton } from '@/components/submit-button'
import { Alert, Field, Select } from '@/components/ui'

export function TransferForm({
  accounts,
  defaultFromId,
  idempotencyKey,
}: {
  accounts: Account[]
  defaultFromId?: string
  idempotencyKey: string
}) {
  const [state, action] = useActionState(transferAction, undefined)
  const v = state?.values
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state?.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <Select
        label="From account"
        name="fromAccountId"
        defaultValue={v?.fromAccountId ?? defaultFromId}
      >
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.type} •••• {a.number.slice(-4)} — {formatMoney(a.balance)}
          </option>
        ))}
      </Select>
      <Field
        label="To account number"
        name="toAccountNumber"
        inputMode="numeric"
        placeholder="10 digits"
        list="own-accounts"
        required
        defaultValue={v?.toAccountNumber}
        error={state?.fieldErrors?.toAccountNumber}
        hint="Another customer's account, or one of yours."
      />
      <datalist id="own-accounts">
        {accounts.map((a) => (
          <option key={a.id} value={a.number}>{`My ${a.type}`}</option>
        ))}
      </datalist>
      <Field
        label="Amount (USD)"
        name="amount"
        inputMode="decimal"
        placeholder="25.00"
        required
        defaultValue={v?.amount}
        error={state?.fieldErrors?.amount}
      />
      <Field
        label="Description (optional)"
        name="description"
        maxLength={140}
        defaultValue={v?.description}
        error={state?.fieldErrors?.description}
      />
      <SubmitButton pendingText="Sending…">Send money</SubmitButton>
    </form>
  )
}
