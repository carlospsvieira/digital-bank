import Link from 'next/link'

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-12">
      <Link
        href="/"
        className="mb-8 text-lg font-bold tracking-tight text-emerald-800 dark:text-emerald-400"
      >
        ◆ Digital Bank
      </Link>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  )
}
