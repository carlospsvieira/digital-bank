import { describe, expect, it } from 'vitest'
import { hashRequest } from './idempotency'

describe('hashRequest', () => {
  it('is independent of key order', () => {
    expect(hashRequest('POST', '/v1/transfers', { a: '1', b: { c: 2, d: 3 } })).toBe(
      hashRequest('POST', '/v1/transfers', { b: { d: 3, c: 2 }, a: '1' }),
    )
  })
  it('differs when body, method or path differ', () => {
    const base = hashRequest('POST', '/v1/transfers', { amount: '100' })
    expect(hashRequest('POST', '/v1/transfers', { amount: '101' })).not.toBe(base)
    expect(hashRequest('POST', '/v1/deposits', { amount: '100' })).not.toBe(base)
    expect(hashRequest('PUT', '/v1/transfers', { amount: '100' })).not.toBe(base)
  })
})
