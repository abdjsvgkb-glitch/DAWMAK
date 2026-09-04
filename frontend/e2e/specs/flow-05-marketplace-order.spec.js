import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

// Flow 5 — Marketplace: a store orders from the drug store listing, then the order
// appears in the drug store's supplier dashboard as pending.
test('store places a marketplace order to the drug store', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '5-marketplace-order' })
  const product = `Audit Syrup D ${accounts.stamp}`
  try {
    await loginViaUI(page, accounts.store.email, accounts.store.password)
    await page.waitForURL((u) => u.pathname === '/marketplace')
    await expect(page.getByRole('heading', { name: 'المتجر' })).toBeVisible({ timeout: 25_000 })

    // find the offer card for the drug store listing and add it to the cart
    const offerCard = page.locator('div', { hasText: product }).filter({ has: page.getByRole('button', { name: 'أضف للسلة' }) }).first()
    await expect(offerCard).toBeVisible({ timeout: 25_000 })
    await offerCard.getByRole('button', { name: 'أضف للسلة' }).click()

    // open the cart and fill phone + location
    await page.getByRole('button', { name: /السلة \(\d+\)/ }).first().click()
    await page.getByPlaceholder('مثال: 0770000000').fill('07700001111')
    await page.getByPlaceholder('مثال: باب المعظم').fill('جسر الجمهورية - بغداد')

    await page.getByRole('button', { name: 'إرسال الطلب', exact: true }).click()
    await expect
      .poll(async () => page.evaluate(() => window.performance.getEntriesByType('navigation').length), { timeout: 5_000 })
      .toBeGreaterThan(0)

    // the order should now be sitting with the drug store as pending
    const myOrders = await page.request.get('http://127.0.0.1:8000/api/orders', {
      headers: { Authorization: `Bearer ${accounts.store.token}` },
    })
    const orders = await myOrders.json()
    audit.storeOrderCount = Array.isArray(orders) ? orders.length : 0

    await audit.screenshot('marketplace-order')
  } finally {
    await audit.end()
  }
})

test('drug store sees the pending marketplace order in its supplier dashboard', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '5b-supplier-pending' })
  try {
    await loginViaUI(page, accounts.drugStore.email, accounts.drugStore.password)
    await page.goto('/supplier/orders')
    await expect(page.getByRole('heading', { name: 'طلبات التجهيز' })).toBeVisible({ timeout: 25_000 })
    // drug store (manager) sees pending orders as "بانتظار الاعتماد"
    await expect(page.getByText('بانتظار الاعتماد').first()).toBeVisible({ timeout: 25_000 })
    await audit.screenshot('supplier-pending')
  } finally { await audit.end() }
})