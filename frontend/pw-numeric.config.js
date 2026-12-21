import { defineConfig } from '@playwright/test'

// Temp numeric audit config: reuses the persisted accounts.json (valid DB tokens)
// without the env-dependent global setup. Delete after the audit.
export default defineConfig({
  testDir: './e2e/specs',
  testMatch: /flow-22-numeric-casts\.spec\.js/,
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: 'e2e-reports/artifacts',
  reporter: [['line']],
  use: {
    baseURL: process.env.PW_BASE_URL || 'http://127.0.0.1:5174',
    locale: 'ar-IQ',
    timezoneId: 'Asia/Baghdad',
    ignoreHTTPSErrors: true,
    viewport: { width: 1366, height: 800 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
})