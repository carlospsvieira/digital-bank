import Link from 'next/link'
import { logoutAction } from './actions'
import { api } from '@/lib/api'
import { requireToken } from '@/lib/session'

export default async function BankLayout({ children }: LayoutProps<'/'>) {
  const token = await requireToken()
  const me = await api.me(token)

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3"
        >
          <Link
            href="/dashboard"
            className="font-bold tracking-tight text-emerald-800 dark:text-emerald-400"
          >
            ◆ Digital Bank
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/dashboard" className="hover:underline">
              Accounts
            </Link>
            <Link href="/deposit" className="hover:underline">
              Deposit
            </Link>
            <Link href="/transfer" className="hover:underline">
              Transfer
            </Link>
            {me.ok && <span className="hidden text-zinc-500 sm:inline">{me.data.name}</span>}
            <form action={logoutAction}>
              <button type="submit" className="text-zinc-600 hover:underline dark:text-zinc-400">
                Sign out
              </button>
            </form>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">{children}</main>
    </div>
  )
}
