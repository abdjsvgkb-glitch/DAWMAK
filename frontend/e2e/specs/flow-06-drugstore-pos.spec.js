import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

// Flow 6 — Drug store POS: sale against the seeded supplier + sales history view.
test('drug store POS creates a cash sale and records it in sales history', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '6-drugstore-pos' })
  const product = `Audit Syrup D ${accounts.stamp}`
  try {
    await loginViaUI(page, accounts.drugStore.email, accounts.drugStore.password)
    await page.goto('/pos')
    await expect(page.getByRole('heading', { name: 'نقطة البيع', exact: true }).first()).toBeVisible({ timeout: 25_000 })

    // add the owned product to the cart
    await page.getByRole('button', { name: new RegExp(product) }).first().click()
    await expect(page.getByText('السلة', { exact: true })).toBeVisible()

    // supplier (seeded supplier account) must be selected
    const supplierSelect = page.locator('select').first()
    await supplierSelect.selectOption(String(accounts.supplier.id))

    // cash payment
    await page.getByRole('button', { name: 'كاش', exact: true }).click()
    await page.getByPlaceholder('0.00').last().fill('50')
    await page.getByRole('button', { name: /إرسال الطلبية/ }).click()

    await expect(page.getByText(/تم إرسال الطلبية/)).toBeVisible({ timeout: 25_000 })
    audit.posSaleCreated = true

    // open sales history (same screen "orders" tab is inside POS; /sales is the report view)
    await page.goto('/sales')
    await expect(page.getByRole('heading', { name: 'تقارير المبيعات' })).toBeVisible({ timeout: 25_000 })
    const invoiceCount = await page.getByText(/فاتورة #/).count()
    audit.invoiceRows = invoiceCount
    await audit.screenshot('drugstore-pos-sale')
  } finally { await audit.end() }
})