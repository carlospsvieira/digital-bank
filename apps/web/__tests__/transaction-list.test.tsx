import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { TransactionList } from '../components/transaction-list'

const base = {
  transactionId: '00000000-0000-4000-8000-000000000000',
  createdAt: '2026-12-01T12:00:00.000Z',
}

describe('TransactionList', () => {
  test('shows an empty state', () => {
    render(<TransactionList items={[]} />)
    expect(screen.getByText('No transactions yet.')).toBeDefined()
  })

  test('formats signed minor-unit amounts', () => {
    render(
      <TransactionList
        items={[
          {
            ...base,
            id: '00000000-0000-4000-8000-000000000001',
            kind: 'deposit',
            description: 'Deposit',
            amount: '12550',
          },
          {
            ...base,
            id: '00000000-0000-4000-8000-000000000002',
            kind: 'transfer',
            description: 'Rent',
            amount: '-100000',
          },
        ]}
      />,
    )
    expect(screen.getByText('+$125.50')).toBeDefined()
    expect(screen.getByText('-$1,000.00')).toBeDefined()
  })
})
