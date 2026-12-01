import { formatMoney } from '@bank/contracts'
import Link from 'next/link'
import { api, unwrap } from '../../load'
import { TransactionList } from '@/components/transaction-list'
import { Alert, ButtonLink, Card } from '@/components/ui'
import { requireToken } from '@/lib/session'

const NOTICES: Record<string, string> = {
  deposit: 'Deposit completed.',
  transfer: 'Transfer completed.',
  opened: 'Account opened.',
}

export default async function AccountPage(props: PageProps<'/accounts/[id]'>) {
  const token = await requireToken()
  const { id } = await props.params
  const search = await props.searchParams
  const cursor = typeof search.cursor === 'string' ? search.cursor : undefined
  const notice = typeof search.notice === 'string' ? NOTICES[search.notice] : undefined

  const [account, page] = await Promise.all([
    api.getAccount(token, id),
    api.listTransactions(token, id, cursor),
  ])
  const a = unwrap(account)
  const txns = unwrap(page)

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard" className="text-sm text-zinc-500 hover:underline">
            ← All accounts
          </Link>
          <h1 className="mt-1 text-2xl font-semibold capitalize">{a.type} account</h1>
          <p className="font-mono text-sm text-zinc-500">
            Account number <span data-testid="account-number">{a.number}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm text-zinc-500">Available balance</p>
          <p
            className="font-mono text-3xl font-semibold tabular-nums"
            data-testid="account-balance"
          >
            {formatMoney(a.balance)}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <ButtonLink href={`/deposit?account=${a.id}`}>Deposit</ButtonLink>
        <ButtonLink href={`/transfer?from=${a.id}`} variant="secondary">
          Transfer
        </ButtonLink>
      </div>
      <Card>
        <h2 className="mb-2 text-lg font-semibold">Transactions</h2>
        <TransactionList items={txns.items} />
        <div className="mt-4 flex justify-between text-sm">
          {cursor ? (
            <Link href={`/accounts/${a.id}`} className="text-emerald-700 underline">
              ← Newest
            </Link>
          ) : (
            <span />
          )}
          {txns.nextCursor && (
            <Link
              href={`/accounts/${a.id}?cursor=${encodeURIComponent(txns.nextCursor)}`}
              className="text-emerald-700 underline"
            >
              Older →
            </Link>
          )}
        </div>
      </Card>
    </div>
  )
}
