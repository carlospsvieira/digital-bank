import type { Metadata } from 'next'
import { Card } from '@/components/ui'
import { RegisterForm } from './register-form'

export const metadata: Metadata = { title: 'Open an account' }

export default function RegisterPage() {
  return (
    <Card>
      <h1 className="mb-1 text-2xl font-semibold">Open an account</h1>
      <p className="mb-6 text-sm text-zinc-500">
        A checking account is created for you. All money is fake.
      </p>
      <RegisterForm />
    </Card>
  )
}
