import { formatMoney, type AccountTransaction } from '@bank/contracts'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

export function TransactionList({ items }: { items: AccountTransaction[] }) {
  if (items.length === 0) {
    return <p className="py-8 text-center text-sm text-zinc-500">No transactions yet.</p>
  }
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800" aria-label="Transactions">
      {items.map((t) => {
        const incoming = !t.amount.startsWith('-')
        return (
          <li key={t.id} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                {t.description}
              </p>
              <p className="text-xs text-zinc-500">
                <span className="capitalize">{t.kind}</span> ·{' '}
                <time dateTime={t.createdAt}>{dateFormat.format(new Date(t.createdAt))} UTC</time>
              </p>
            </div>
            <span
              className={`shrink-0 font-mono tabular-nums ${incoming ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-900 dark:text-zinc-100'}`}
            >
              {incoming ? '+' : ''}
              {formatMoney(t.amount)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
