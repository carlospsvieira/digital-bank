'use client'

import { Alert } from '@/components/ui'

export default function BankError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <Alert>
        Something went wrong{error.digest ? ` (ref ${error.digest})` : ''}. The API may be waking
        up.
      </Alert>
      <button onClick={reset} className="self-start text-sm font-medium text-emerald-700 underline">
        Try again
      </button>
    </div>
  )
}
