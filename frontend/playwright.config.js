import { defineConfig, devices } from '@playwright/test'

// Read-only E2E audit suite for DAWMAK.
// Credentials come from environment variables (never hard-code real production secrets).
//   PW_BASE_URL   -> frontend origin          (default http://127.0.0.1:5174)
//   PW_API_URL    -> backend origin           (default http://127.0.0.1:8000)
//   PW_ADMIN_EMAIL / PW_ADMIN_PASSWORD        (defaults admin@example.com / password)
//   PW_SUPPLIER_EMAIL / PW_SUPPLIER_PASSWORD  (defaults supplier@example.com / password)
//   PW_WORKERS    -> number of parallel workers (default 2)

export default defineConfig({
  testDir: './e2e/specs',
  globalSetup: './e2e/global-setup.js',
  fullyParallel: false,
  workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : 2,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  outputDir: 'e2e-reports/artifacts',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'e2e-reports/playwright-report', open: 'never' }],
    ['json', { outputFile: 'e2e-reports/results.json' }],
  ],
  use: {
    baseURL: process.env.PW_BASE_URL || 'http://127.0.0.1:5174',
    locale: 'ar-IQ',
    timezoneId: 'Asia/Baghdad',
    ignoreHTTPSErrors: true,
    viewport: { width: 1366, height: 800 },
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /flow-18-mobile/,
    },
    {
      name: 'mobile',
      testMatch: /flow-18-mobile/,
      use: { ...devices['iPhone 13'], browserName: 'chromium', viewport: { width: 390, height: 844 } },
    },
  ],
})
