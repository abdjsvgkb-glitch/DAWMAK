import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi

async function createOrderPair(request, stamp, { clientId } = {}) {
  const ds = accounts.drugStore
  const orderIds = []
  for (const method of ['cash', 'credit']) {
    const body = {
      customer_name: `QA Order ${method} ${stamp}`,
      customer_phone: '07700004444',
      drug_store_id: Number(ds.id),
      supplier_id: ds.id,
      items: [{ product_id: accounts.productDS.id, quantity: 1 }],
      payment_method: method,
    }
if (method === 'credit') body.client_id = String(clientId)
    const order = await apiRequest(request, 'POST', `${api}/orders`, { token: ds.token, body })
    expect(order.status).toBe(201)
    orderIds.push({ method, id: order.data.id ?? order.data.order?.id })
  }
  return orderIds
}

// Scenario (g): the merchant order lifecycle is enforced by the supplier API.
test('merchant order lifecycle via API (accept/approve/start/complete)', async ({ request }) => {
  const phA = accounts.pharmacyA
  const ds = accounts.drugStore
  const stamp = Date.now().toString(36)

  const client = await apiRequest(request, 'POST', `${api}/clients`, {
    token: ds.token, body: { name: `QA Client ${stamp}`, phone: '07700003333' },
  })
  expect(client.status).toBe(201)
  const clientId = client.data.id ?? client.data.client_id

  const supplier = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: ds.token,
    body: { name: `QA Supplier ${stamp}`, email: `supplier.${stamp}@dawmak-audit.test`, password: 'Supplier-pass-123!', role: 'supplier' },
  })
  expect(supplier.status).toBe(201)
  const supplierId = supplier.data.id ?? supplier.data.user_id

  const orderIds = await createOrderPair(request, stamp, { clientId })
  expect(orderIds.length).toBe(2)

  for (const { id } of orderIds) {
    const approve = await apiRequest(request, 'PATCH', `${api}/supplier/orders/${id}/approve`, { token: ds.token, body: { supplier_id: supplierId } })
    const accept = await apiRequest(request, 'PATCH', `${api}/supplier/orders/${id}/accept`, { token: ds.token })
    const start = await apiRequest(request, 'PATCH', `${api}/supplier/orders/${id}/start`, { token: ds.token })
    const complete = await apiRequest(request, 'PATCH', `${api}/supplier/orders/${id}/complete`, { token: ds.token })
    expect(approve.ok).toBe(true)
    expect(accept.ok).toBe(true)
    expect(start.ok).toBe(true)
    expect(complete.ok).toBe(true)
  }

  const orders = await apiRequest(request, 'GET', `${api}/orders`, { token: ds.token })
  expect(orders.status).toBe(200)
  const blob = JSON.stringify(orders.data)
  expect(blob).toContain('cash')
  expect(blob).toContain('credit')
})

// Scenario (g): the supplier UI renders the pending order and an Accept control.
test('supplier UI renders pending order with Accept control', async ({ page, request }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '15-ui' })
  const ds = accounts.drugStore
  const stamp = Date.now().toString(36)
  const client = await apiRequest(request, 'POST', `${api}/clients`, {
    token: ds.token, body: { name: `QA Client UI ${stamp}`, phone: '07700005555' },
  })
  const orderId = (await createOrderPair(request, stamp, { clientId: client.data.id ?? client.data.client_id }))[0].id
  const approve = await apiRequest(request, 'PATCH', `${api}/supplier/orders/${orderId}/approve`, {
    token: ds.token, body: { supplier_id: accounts.supplier.id },
  })
  expect(approve.ok).toBe(true)

  await loginViaUI(page, accounts.supplier.email, accounts.supplier.password)
  await page.goto('/supplier/orders')
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
  await expect(page.getByRole('button', { name: new RegExp(`طلبية #${orderId}`) }).first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: new RegExp(`طلبية #${orderId}`) }).first().click()
  await expect(page.getByRole('button', { name: 'قبول الطلبية' }).first()).toBeVisible({ timeout: 15_000 })
  await audit.screenshot('supplier-orders-pending')
  await audit.end()
})
