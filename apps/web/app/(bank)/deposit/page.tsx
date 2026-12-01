import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import { api, unwrap } from '../load'
import { Card } from '@/components/ui'
import { requireToken } from '@/lib/session'
import { DepositForm } from './deposit-form'

export const metadata: Metadata = { title: 'Deposit' }

export default async function DepositPage(props: PageProps<'/deposit'>) {
  const token = await requireToken()
  const { items } = unwrap(await api.listAccounts(token))
  const account = (await props.searchParams).account
  return (
    <Card className="mx-auto w-full max-w-md">
      <h1 className="mb-1 text-2xl font-semibold">Deposit money</h1>
      <p className="mb-6 text-sm text-zinc-500">
        Simulated: funds come from an external source. No real money involved.
      </p>
      {/* A fresh idempotency key per render: retries of this form can only deposit once. */}
      <DepositForm
        accounts={items}
        defaultAccountId={typeof account === 'string' ? account : undefined}
        idempotencyKey={randomUUID()}
      />
    </Card>
  )
}
