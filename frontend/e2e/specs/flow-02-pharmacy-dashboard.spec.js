import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

// Flow 2 — Pharmacy dashboard.
test('pharmacy A dashboard loads with quick actions', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '2-pharmacy-dashboard' })
  try {
    await loginViaUI(page, accounts.pharmacyA.email, accounts.pharmacyA.password)
    await page.waitForURL((u) => u.pathname === '/dashboard')
    await expect(page.getByText('بيع جديد', { exact: true })).toBeVisible({ timeout: 25_000 })
    await expect(page.getByText('طلب من مذخر', { exact: true })).toBeVisible()
    await expect(page.getByText('إضافة مخزون', { exact: true })).toBeVisible()
    const statusGT = await page.locator('text=/النظام يعمل بنجاح/').count()
    audit.systemHealthy = statusGT > 0
    await audit.screenshot('dashboard')
  } finally { await audit.end() }
})
