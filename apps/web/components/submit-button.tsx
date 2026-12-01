'use client'

import { useFormStatus } from 'react-dom'
import { buttonClass } from './ui'

/** Disabled while the form is submitting — first line of defence against double submits. */
export function SubmitButton({
  children,
  pendingText,
}: {
  children: React.ReactNode
  pendingText?: string
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className={buttonClass('primary')}
    >
      {pending ? (pendingText ?? 'Working…') : children}
    </button>
  )
}
