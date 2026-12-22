import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts, stamp } = loadAccounts()
const API = process.env.PW_API_URL || 'http://127.0.0.1:8000'

// Flow 4 — Pharmacy POS: search, add to cart, cash checkout.
test('pharmacy POS: search product, complete a cash sale', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '4-pharmacy-pos' })
  const product = `Audit Capsule A ${stamp}`
  try {
    await loginViaUI(page, accounts.pharmacyA.email, accounts.pharmacyA.password)
    await page.goto('/pharmacy/pos')
    await expect(page.getByRole('heading', { name: 'نقطة البيع', exact: true }).first()).toBeVisible({ timeout: 25_000 })

    // search flow (F2 search box)
    const search = page.getByPlaceholder('بحث بالاسم أو الباركود... (F2)')
    await search.fill('Audit Capsule')
    await page.getByRole('button', { name: 'بحث', exact: true }).click()

    // add the batch to the cart from the search results
    const group = page.locator('div.mb-2', { hasText: product })
    const addBtn = group.getByRole('button').first()
    await expect(addBtn).toBeVisible({ timeout: 15_000 })
    await addBtn.click()

    // cart should now hold the item
    await expect(page.getByText('الفاتورة الحالية', { exact: true })).toBeVisible()
    await expect(page.getByText(product).last()).toBeVisible()

    // cash payment
    await page.getByRole('button', { name: 'نقدي', exact: true }).click()
    await page.getByPlaceholder(/المبلغ المستلم/).fill('100')
    await page.getByRole('button', { name: /إتمام البيع/ }).click()

    await expect(page.getByText('تمت عملية البيع بنجاح')).toBeVisible({ timeout: 25_000 })
    audit.saleCompleted = true

    // read back the order from the API to prove persistence
    const res = await page.request.get(`${API}/api/orders`, {
      headers: { Authorization: `Bearer ${accounts.pharmacyA.token}` },
    })
    const orders = await res.json()
    audit.orderCountAfterSale = Array.isArray(orders) ? orders.length : null
    await audit.screenshot('pos-sale-complete')
  } finally { await audit.end() }
})
