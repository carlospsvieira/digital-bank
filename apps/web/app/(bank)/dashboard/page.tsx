import { formatMoney } from '@bank/contracts'
import type { Metadata } from 'next'
import Link from 'next/link'
import { openAccountAction } from '../actions'
import { api, unwrap } from '../load'
import { Alert, ButtonLink, Card, buttonClass } from '@/components/ui'
import { requireToken } from '@/lib/session'

export const metadata: Metadata = { title: 'Accounts' }

export default async function DashboardPage(props: PageProps<'/dashboard'>) {
  const token = await requireToken()
  const { items: accounts } = unwrap(await api.listAccounts(token))
  const total = accounts.reduce((sum, a) => sum + BigInt(a.balance), 0n)
  const welcome = (await props.searchParams).welcome === '1'

  return (
    <div className="flex flex-col gap-6">
      {welcome && (
        <Alert tone="success">
          Welcome! Your checking account is ready. Make a deposit to get started.
        </Alert>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500">Total balance</p>
          <p className="font-mono text-4xl font-semibold tabular-nums" data-testid="total-balance">
            {formatMoney(total)}
          </p>
        </div>
        <div className="flex gap-2">
          <ButtonLink href="/deposit">Deposit</ButtonLink>
          <ButtonLink href="/transfer" variant="secondary">
            Transfer
          </ButtonLink>
        </div>
      </div>

      <Card>
        <h1 className="mb-4 text-lg font-semibold">Your accounts</h1>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {accounts.map((a) => (
            <li key={a.id}>
              <Link
                href={`/accounts/${a.id}`}
                className="-mx-2 flex items-center justify-between rounded-lg px-2 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                <span>
                  <span className="block font-medium capitalize">{a.type}</span>
                  <span className="font-mono text-xs text-zinc-500">•••• {a.number.slice(-4)}</span>
                </span>
                <span className="font-mono tabular-nums">{formatMoney(a.balance)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <form
          action={openAccountAction}
          className="mt-4 flex flex-wrap gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"
        >
          <button name="type" value="savings" className={buttonClass('secondary')}>
            + Open savings account
          </button>
          <button name="type" value="checking" className={buttonClass('secondary')}>
            + Open checking account
          </button>
        </form>
      </Card>
    </div>
  )
}
