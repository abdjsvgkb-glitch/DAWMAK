import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts, stamp } = loadAccounts()
const API = process.env.PW_API_URL || 'http://127.0.0.1:8000'

// Flow 5 — Marketplace: a store orders from the drug store listing, then the order
// appears in the drug store's supplier dashboard as pending.
test('store places a marketplace order to the drug store', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '5-marketplace-order' })
  const product = `Audit Syrup D ${stamp}`
  try {
    await loginViaUI(page, accounts.store.email, accounts.store.password)
    await page.waitForURL((u) => u.pathname === '/marketplace')
    await expect(page.getByRole('heading', { name: 'المتجر' })).toBeVisible({ timeout: 25_000 })

    // The marketplace opens on the vendor directory. Enter the seeded seller
    // first, then add its listing from the seller's product grid.
    const vendorCard = page.locator('div.card').filter({ hasText: accounts.drugStore.name }).first()
    await expect(vendorCard).toBeVisible({ timeout: 25_000 })
    await vendorCard.click()

    const offerCard = page.locator('div', { hasText: product }).filter({ has: page.getByRole('button', { name: 'أضف', exact: true }) }).first()
    await expect(offerCard).toBeVisible({ timeout: 25_000 })
    await offerCard.getByRole('button', { name: 'أضف', exact: true }).click()

    // open the cart and fill phone + location
    await page.getByRole('button', { name: /^السلة/ }).first().click()
    await page.getByPlaceholder('أدخل رقم الهاتف').fill('07700001111')
    await page.getByPlaceholder('أدخل الموقع أو العنوان').fill('جسر الجمهورية - بغداد')

    await page.getByRole('button', { name: 'إرسال الطلب', exact: true }).click()
    // the order should now be sitting with the drug store as pending
    const findPlacedOrder = async () => {
      const response = await page.request.get(`${API}/api/orders`, {
        headers: { Authorization: `Bearer ${accounts.drugStore.token}` },
      })
      if (!response.ok()) return null
      const orders = await response.json()
      return orders.find((order) => {
        const items = order.order_items || order.orderItems || []
        return Number(order.drug_store_id) === Number(accounts.drugStore.id)
          && items.some((item) => Number(item.product_id) === Number(accounts.productDS.id)
            && (!accounts.productDS.marketplaceListingId || Number(item.listing_id) === Number(accounts.productDS.marketplaceListingId)))
      }) ?? null
    }
    await expect.poll(findPlacedOrder, { timeout: 10_000 }).not.toBeNull()
    const placedOrder = await findPlacedOrder()
    expect(placedOrder.status).toBe('pending')
    audit.storeOrderId = placedOrder.id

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

test('store order history loads when opening /orders directly', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '5c-store-order-history' })
  try {
    await loginViaUI(page, accounts.store.email, accounts.store.password)
    await page.goto('/orders')
    await expect(page.getByText(accounts.productDS.name, { exact: true })).toBeVisible({ timeout: 25_000 })
    await expect(page.getByText('قيد الانتظار').first()).toBeVisible({ timeout: 10_000 })
    await audit.screenshot('store-order-history')
  } finally {
    await audit.end()
  }
})
