import { describe, expect, it } from 'vitest'
import { PositiveAmount, formatMoney, parseMoneyInput } from './money'

describe('formatMoney', () => {
  it.each([
    [0n, '$0.00'],
    [5n, '$0.05'],
    [1250n, '$12.50'],
    [123456789n, '$1,234,567.89'],
    [-1050n, '-$10.50'],
    ['99', '$0.99'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatMoney(input)).toBe(expected)
  })
})

describe('parseMoneyInput', () => {
  it.each([
    ['12', 1200n],
    ['12.5', 1250n],
    ['12.05', 1205n],
    ['$1,234.56', 123456n],
    [' 0.01 ', 1n],
  ])('parses %s', (input, expected) => {
    expect(parseMoneyInput(input)).toBe(expected)
  })

  it.each(['', 'abc', '-5', '1.234', '1.2.3', '1e5'])('rejects %s', (input) => {
    expect(parseMoneyInput(input)).toBeNull()
  })

  it('never loses precision like floats do (0.1 + 0.2)', () => {
    expect(parseMoneyInput('0.1')! + parseMoneyInput('0.2')!).toBe(parseMoneyInput('0.3'))
  })
})

describe('PositiveAmount', () => {
  it('accepts valid amounts', () => {
    expect(PositiveAmount.safeParse('1').success).toBe(true)
    expect(PositiveAmount.safeParse('100000000').success).toBe(true)
  })
  it.each(['0', '-1', '1.5', 'abc', '100000001'])('rejects %s', (v) => {
    expect(PositiveAmount.safeParse(v).success).toBe(false)
  })
})
