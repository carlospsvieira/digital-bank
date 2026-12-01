/** State returned by Server Actions to `useActionState`. */
export type FormState =
  | {
      error?: string
      fieldErrors?: Record<string, string>
      values?: Record<string, string>
    }
  | undefined
