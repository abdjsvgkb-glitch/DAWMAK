import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const { accounts, seeded } = loadAccounts()
const API = process.env.PW_API_URL || 'http://127.0.0.1:8000'

// Flow 7 — Supplier order acceptance: a fresh order is pushed to the seeded supplier,
// who accepts it from the supplier dashboard.
test('supplier receives and accepts an order', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '7-supplier-orders' })
  const product = seeded.drugStoreProducts[0]
  try {
    // 1) drug store creates an order routed to the seeded supplier (state change is inside
    //    dedicated test accounts only)
    const created = await apiRequest(page.request, 'POST', `${API}/api/orders`, {
      token: accounts.drugStore.token,
      body: {
        drug_store_id: accounts.drugStore.id,
        supplier_id: accounts.supplier.id,
        payment_method: 'cash',
        amount_paid: '9',
        discount_percent: 0,
        items: [{ product_id: product.id, quantity: 1, price: 9 }],
      },
    })
    expect(created.ok, `order creation failed: ${created.status} ${JSON.stringify(created.data)}`).toBeTruthy()
    audit.createdOrderId = created.data?.id ?? null

    // A team supplier cannot accept a pending order until its drug-store
    // manager approves it and assigns that supplier.
    const approved = await apiRequest(page.request, 'PATCH', `${API}/api/supplier/orders/${created.data.id}/approve`, {
      token: accounts.drugStore.token,
      body: { supplier_id: accounts.supplier.id },
    })
    expect(approved.ok, `manager approval failed: ${approved.status} ${JSON.stringify(approved.data)}`).toBeTruthy()
    audit.managerApproved = true

    // 2) the seeded supplier accepts it through the UI
    await loginViaUI(page, accounts.supplier.email, accounts.supplier.password)
    await page.waitForURL((u) => u.pathname === '/supplier/orders')
    await expect(page.getByRole('heading', { name: 'طلبات التجهيز' })).toBeVisible({ timeout: 25_000 })

    const accept = page.getByRole('button', { name: 'قبول الطلبية' }).first()
    await expect(accept).toBeVisible({ timeout: 25_000 })
    await accept.click()

    // once accepted the status shows "مقبولة"
    await expect(page.getByText('مقبولة').first()).toBeVisible({ timeout: 25_000 })
    audit.supplierAccepted = true
    await audit.screenshot('supplier-accepted')
  } finally { await audit.end() }
})
