import { defineConfig, devices } from '@playwright/test'

const PORT = process.env.PORT || 3000
const baseURL = `http://localhost:${PORT}`
const API_URL = process.env.API_URL || 'http://localhost:4000'
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://bank:bank@localhost:5432/bank'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  // Full stack: the API (migrated DB required: `npm run db:up`) and a production build of the web app.
  webServer: [
    {
      command: 'npm run start:e2e',
      cwd: '../api',
      url: `${API_URL}/ready`,
      timeout: 60 * 1000,
      reuseExistingServer: !process.env.CI,
      env: {
        DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET || 'e2e-secret-that-is-long-enough-0123456789',
        NODE_ENV: 'production',
        LOG_LEVEL: 'warn',
        WORKER_MODE: 'inline',
      },
    },
    {
      command: 'npm run build && npm run start',
      url: baseURL,
      timeout: 180 * 1000,
      reuseExistingServer: !process.env.CI,
      // Cookies can't be Secure over plain http://localhost in every browser.
      env: { API_URL, COOKIE_SECURE: 'false' },
    },
  ],
})
