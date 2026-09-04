import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

// Flow 3 — Pharmacy inventory: tabs, stats and the seeded item.
test('pharmacy A inventory page lists stock with tabs and the seeded product', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '3-pharmacy-inventory' })
  try {
    await loginViaUI(page, accounts.pharmacyA.email, accounts.pharmacyA.password)
    await page.goto('/pharmacy/inventory')
    await expect(page.getByRole('heading', { name: 'المخزون الصيدلاني' })).toBeVisible({ timeout: 25_000 })
    for (const tab of ['الكل', 'متوفر', 'منخفض', 'قرب الانتهاء', 'منتهي']) {
      await expect(page.getByRole('button', { name: tab, exact: true }).first()).toBeVisible()
    }
    const product = `Audit Capsule A ${accounts.stamp}`
    await expect(page.getByText(product).first()).toBeVisible({ timeout: 20_000 })
    await audit.screenshot('inventory')
  } finally { await audit.end() }
})