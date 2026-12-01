import type { Metadata } from 'next'
import { Card } from '@/components/ui'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage(props: PageProps<'/login'>) {
  const params = await props.searchParams
  const next = typeof params.next === 'string' ? params.next : undefined
  return (
    <Card>
      <h1 className="mb-1 text-2xl font-semibold">Sign in</h1>
      <p className="mb-6 text-sm text-zinc-500">
        Demo: <code>demo@digitalbank.dev</code> / <code>demo-password-123</code>
      </p>
      <LoginForm next={next} expired={params.expired === '1'} />
    </Card>
  )
}
