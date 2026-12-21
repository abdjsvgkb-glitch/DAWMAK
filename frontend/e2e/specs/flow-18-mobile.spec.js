import { test, expect } from '@playwright/test'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

test('mobile pharmacy: navigation, dashboard and POS fit the viewport', async ({ page }) => {
  await loginViaUI(page, accounts.pharmacyA.email, accounts.pharmacyA.password)
  await page.waitForURL((url) => url.pathname === '/dashboard', { timeout: 25_000 })
  await expect(page.getByText('بيع جديد', { exact: true })).toBeVisible()

  const dashboardWidth = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }))
  expect(dashboardWidth.content).toBeLessThanOrEqual(dashboardWidth.viewport + 1)

  const posLink = page.getByRole('link', { name: /بيع جديد/ }).first()
  await posLink.click()
  await expect(page.locator('input').first()).toBeVisible({ timeout: 15_000 })
  const posWidth = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }))
  expect(posWidth.content).toBeLessThanOrEqual(posWidth.viewport + 1)
})
