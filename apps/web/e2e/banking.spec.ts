import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

async function register(page: Page) {
  const email = `e2e-${randomUUID().slice(0, 8)}@test.dev`
  await page.goto('/register')
  await page.getByLabel('Full name').fill('E2E Tester')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('e2e-password-123')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  return email
}

test('protected pages redirect to login', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/)
})

test('register → deposit → open savings → transfer → history → sign out', async ({ page }) => {
  await register(page)
  await expect(page.getByTestId('total-balance')).toHaveText('$0.00')

  // Deposit $150.25 into checking
  await page.getByRole('link', { name: 'Deposit' }).first().click()
  await page.getByLabel('Amount (USD)').fill('150.25')
  await page.getByRole('button', { name: 'Deposit' }).click()
  await expect(page.getByRole('status')).toHaveText('Deposit completed.')
  await expect(page.getByTestId('account-balance')).toHaveText('$150.25')
  const checkingUrl = page.url()

  // Open a savings account and capture its number
  await page.getByRole('link', { name: '← All accounts' }).click()
  await page.getByRole('button', { name: '+ Open savings account' }).click()
  await expect(page.getByRole('status')).toHaveText('Account opened.')
  const savingsNumber = (await page.getByTestId('account-number').textContent())!.trim()

  // Overdraft attempt is rejected with a clear message
  await page.goto('/transfer')
  await page.getByLabel('To account number').fill(savingsNumber)
  await page.getByLabel('Amount (USD)').fill('1000')
  await page.getByRole('button', { name: 'Send money' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Insufficient funds')

  // Valid transfer (form keeps the values after an error)
  await page.getByLabel('Amount (USD)').fill('50')
  await page.getByLabel('Description (optional)').fill('Rainy day fund')
  await page.getByRole('button', { name: 'Send money' }).click()
  await expect(page.getByRole('status')).toHaveText('Transfer completed.')
  await expect(page.getByTestId('account-balance')).toHaveText('$100.25')
  await expect(page.getByRole('list', { name: 'Transactions' })).toContainText('Rainy day fund')

  await page.goto(checkingUrl.split('?')[0]!)
  await page.goto('/dashboard')
  await expect(page.getByTestId('total-balance')).toHaveText('$150.25')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

test('validation errors are shown inline', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Full name').fill('X')
  await page.getByLabel('Email').fill('not-an-email')
  await page.getByLabel('Password').fill('short')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('must be at least 8 characters')).toBeVisible()
})
