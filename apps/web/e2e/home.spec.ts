import { expect, test } from '@playwright/test'

test('home page renders a heading and entry points', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open an account' })).toBeVisible()
})
