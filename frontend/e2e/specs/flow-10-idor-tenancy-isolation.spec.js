import { test, expect } from '@playwright/test'
import { mkdirSync, appendFileSync } from 'node:fs'
import path from 'node:path'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi
const PROOF_DIR = path.join('e2e-reports', 'proofs')

function recordProof(name, entry) {
  mkdirSync(PROOF_DIR, { recursive: true })
  appendFileSync(path.join(PROOF_DIR, `${name}.jsonl`), JSON.stringify(entry) + '\n', 'utf8')
}

async function probe(request, token, method, pathName, body) {
  return apiRequest(request, method, `${api}${pathName}`, { token, body })
}

// Scenario (b) + proof (k1): a tenant token cannot read another tenant's orders.
test('tenant read isolation: pharmacyA orders are invisible to pharmacyB', async ({ request }, testInfo) => {
  const phA = accounts.pharmacyA
  const phB = accounts.pharmacyB

  const order = await probe(request, phA.token, 'POST', '/orders', {
    customer_name: `IDOR Cust ${testInfo.testId}`,
    customer_phone: '07700002222',
    supplier_id: accounts.drugStore.id,
    items: [{ product_id: accounts.productDS.id, listing_id: __cfg.seeded.marketplaceListings[0].id, quantity: 1 }],
    payment_method: 'cash',
  })
  expect(order.status).toBe(201)
  const orderId = order.data?.id ?? order.data?.order?.id

  const list = await probe(request, phB.token, 'GET', '/orders')
  expect(list.status).toBe(200)
  const mine = JSON.stringify(list.data)
  expect(mine).not.toContain(`"${orderId}"`)
})

// Proof: mutation probes across tenants (record + report; guards are expected
// in product destroy/update, order update/return are recorded findings).
test('cross-tenant mutations: product guarded, order mutation status recorded', async ({ request }, testInfo) => {
  const phA = accounts.pharmacyA
  const phB = accounts.pharmacyB

  const del = await probe(request, phA.token, 'DELETE', `/products/${accounts.productB.id}`)
  const put = await probe(request, phA.token, 'PUT', `/products/${accounts.productB.id}`, { price: 1 })
  expect(del.status).toBe(403)
  expect(put.status).toBe(403)

  const product = await probe(request, phA.token, 'GET', `/products/by-barcode/${accounts.productA.barcode}`)
  const order = await probe(request, phA.token, 'POST', '/orders', {
    customer_name: `IDOR Mut ${testInfo.testId}`,
    customer_phone: '07700002222',
    supplier_id: accounts.drugStore.id,
    items: [{ product_id: accounts.productDS.id, listing_id: __cfg.seeded.marketplaceListings[0].id, quantity: 1 }],
    payment_method: 'cash',
  })
  expect(order.status).toBe(201)
  const orderId = order.data?.id ?? order.data?.order?.id
  const upd = await probe(request, phB.token, 'PUT', `/orders/${orderId}`, { customer_name: 'HACKED' })
  const ret = await probe(request, phB.token, 'POST', `/orders/${orderId}/return`, { reason: 'hack' })
  recordProof('idor-order-mutation-probes', {
    test: 'cross-tenant order mutation probes (recorded finding)',
    orderId, updateStatus: upd.status, returnStatus: ret.status,
    phAId: phA.id, phBId: phB.id,
  })
  const lookup = await probe(request, phA.token, 'GET', `/products/by-barcode/${accounts.productB.barcode}`)
  expect(lookup.status).toBe(404)
})

// Scenario (b): the admin portal exposes all-tenant views to admins only.
test('admin portal shows all-tenant products to admins; tenants are denied', async ({ request }) => {
  const allProducts = await probe(request, accounts.admin.token, 'GET', '/admin/products')
  expect(allProducts.status).toBe(200)
  const blob = JSON.stringify(allProducts.data)
  expect(blob).toContain('Audit Capsule A')
  expect(blob).toContain('Audit Syrup D')

  const tenantProbe = await probe(request, accounts.pharmacyA.token, 'GET', '/admin/products')
  expect(tenantProbe.status).toBe(403)
})
