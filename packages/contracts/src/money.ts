import { z } from 'zod'

/**
 * Money is always an integer number of minor units (cents).
 * - In the database: `bigint`
 * - In TypeScript: `bigint`
 * - On the wire (JSON): a string of digits, e.g. "1250" = $12.50
 * Never use floating point numbers for money.
 */

/** Largest single deposit/transfer: $1,000,000.00 */
export const MAX_AMOUNT_MINOR = 100_000_000n

/** Non-negative integer string, used for balances and responses. */
export const MinorUnits = z.string().regex(/^-?\d+$/, 'must be an integer amount in minor units')

/** Positive amount for requests (deposits, transfers). */
export const PositiveAmount = z
  .string()
  .regex(/^\d+$/, 'must be a positive integer amount in minor units')
  // Zod 4 still runs refinements after a failed regex, so guard before BigInt()
  .refine((v) => !/^\d+$/.test(v) || BigInt(v) > 0n, 'must be greater than zero')
  .refine((v) => !/^\d+$/.test(v) || BigInt(v) <= MAX_AMOUNT_MINOR, 'exceeds the maximum amount')

export const Currency = z.enum(['USD'])
export type Currency = z.infer<typeof Currency>

/** Format minor units as a human-readable amount, e.g. 123456n → "$1,234.56". */
export function formatMoney(minor: bigint | string, currency: Currency = 'USD'): string {
  const value = typeof minor === 'string' ? BigInt(minor) : minor
  const negative = value < 0n
  const abs = negative ? -value : value
  const major = abs / 100n
  const cents = (abs % 100n).toString().padStart(2, '0')
  const grouped = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const symbol = currency === 'USD' ? '$' : `${currency} `
  return `${negative ? '-' : ''}${symbol}${grouped}.${cents}`
}

/**
 * Parse user input like "12", "12.5", "1,234.56" into minor units.
 * Returns null for invalid input (more than 2 decimals, letters, negatives…).
 */
export function parseMoneyInput(input: string): bigint | null {
  const cleaned = input.trim().replace(/[$,\s]/g, '')
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const major = BigInt(match[1]!)
  const cents = BigInt((match[2] ?? '').padEnd(2, '0'))
  return major * 100n + cents
}
