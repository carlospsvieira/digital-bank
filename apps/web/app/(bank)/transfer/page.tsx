import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import { api, unwrap } from '../load'
import { Card } from '@/components/ui'
import { requireToken } from '@/lib/session'
import { TransferForm } from './transfer-form'

export const metadata: Metadata = { title: 'Transfer' }

export default async function TransferPage(props: PageProps<'/transfer'>) {
  const token = await requireToken()
  const { items } = unwrap(await api.listAccounts(token))
  const from = (await props.searchParams).from
  return (
    <Card className="mx-auto w-full max-w-md">
      <h1 className="mb-6 text-2xl font-semibold">Transfer money</h1>
      <TransferForm
        accounts={items}
        defaultFromId={typeof from === 'string' ? from : undefined}
        idempotencyKey={randomUUID()}
      />
    </Card>
  )
}
