import { ButtonLink } from '@/components/ui'

const FEATURES = [
  {
    title: 'Double-entry ledger',
    body: 'Every cent is recorded twice and the books always balance — enforced in code and in Postgres.',
  },
  {
    title: 'Safe retries',
    body: 'Idempotency keys mean a double-click or network retry can never send money twice.',
  },
  {
    title: 'Secure by design',
    body: 'Tokens live in httpOnly cookies; the browser never talks to the API directly.',
  },
]

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-12 px-4 py-16">
      <div className="flex flex-col gap-6">
        <p className="font-bold tracking-tight text-emerald-800 dark:text-emerald-400">
          ◆ Digital Bank
        </p>
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Banking that keeps its books straight.
        </h1>
        <p className="max-w-xl text-lg text-zinc-600 dark:text-zinc-400">
          A fictional bank built to show how real money-movement systems work: accounts, deposits
          and transfers on a double-entry ledger.
        </p>
        <div className="flex gap-3">
          <ButtonLink href="/register">Open an account</ButtonLink>
          <ButtonLink href="/login" variant="secondary">
            Sign in
          </ButtonLink>
        </div>
      </div>
      <ul className="grid gap-4 sm:grid-cols-3">
        {FEATURES.map((f) => (
          <li
            key={f.title}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="font-semibold">{f.title}</h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{f.body}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}
