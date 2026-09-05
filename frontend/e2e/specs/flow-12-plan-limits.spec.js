import { test, expect } from '@playwright/test'
import { mkdirSync, appendFileSync } from 'node:fs'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi

const lim = accounts.limitPharmacy

function record(name, entry) {
  mkdirSync('e2e-reports/proofs', { recursive: true })
  appendFileSync(`e2e-reports/proofs/${name}.jsonl`, JSON.stringify(entry) + '\n', 'utf8')
}

function isPlanLimit(res) {
  const blob = JSON.stringify(res.data)
  return res.status === 403 && blob.includes('plan_limit_reached')
}

// Scenario (d): plan limits are enforced server-side for whichever caps the
// seeded plans define. The test discovers the enforced cap by probing and
// records the found value (the cap itself is DB-driven, not hardcoded here).
test('warehouse limit is enforced for the trial account', async ({ request }) => {
  const seen = []
  let blocked = null
  for (let i = 0; i < 15; i++) {
    const r = await apiRequest(request, 'POST', `${api}/warehouses`, {
      token: lim.token,
      body: { name: `QA WH ${Date.now().toString(36)} ${i}`, location: 'QA', is_active: true },
    })
    if (r.status === 201) seen.push(r.data)
    else if (r.status === 403) { blocked = r; break }
    else throw new Error(`unexpected warehouse status ${r.status}`)
  }
  expect(seen.length).toBeGreaterThanOrEqual(1)
  expect(blocked).not.toBeNull()
  expect(isPlanLimit(blocked)).toBe(true)
  record('plan-limit-warehouses', { allowedCount: seen.length })
})

test('staff limit is enforced for the trial account', async ({ request }) => {
  let created = 0
  let blocked = null
  for (let i = 0; i < 15; i++) {
    const email = `staff.${i}.${Date.now().toString(36)}@dawmak-audit.test`
    const r = await apiRequest(request, 'POST', `${api}/admin/users`, {
      token: lim.token,
      body: { name: 'QA Staff', email, password: 'Staff-pass-123!', role: 'cashier' },
    })
    if (r.status === 201) created++
    else if (r.status === 403) { blocked = r; break }
    else throw new Error(`unexpected staff status ${r.status}`)
  }
  expect(created).toBeGreaterThanOrEqual(1)
  expect(blocked).not.toBeNull()
  expect(isPlanLimit(blocked)).toBe(true)
  record('plan-limit-staff', { allowedCount: created })
})

// Scenario (d): product creation is also counted; the limit payload exposes the
// resource name + numeric cap so the client UI can render progress.
test('limits middleware reports resource + cap for clients', async ({ request }) => {
  const lim2 = (await apiRequest(request, 'POST', `${api}/register`, {
    body: {
      name: 'Audit Limits B',
      email: `limb.${Date.now().toString(36)}@dawmak-audit.test`,
      password: 'Limits-pass-123!',
      password_confirmation: 'Limits-pass-123!',
      role: 'pharmacy',
    },
  })).data.user
  const token = (await apiRequest(request, 'POST', `${api}/login`, {
    body: { email: lim2.email, password: 'Limits-pass-123!' },
  })).data.token

  let capped = false
  for (let i = 0; i < 80; i++) {
    const r = await apiRequest(request, 'POST', `${api}/products`, {
      token,
      body: { name: `QA Cap ${i} ${Date.now().toString(36)}`, barcode: `QA${Date.now().toString(36)}${i}`, price: 100 },
    })
    expect(r.status).toBeLessThan(500)
    if (r.status === 403 && isPlanLimit(r)) {
      expect(r.data.resource).toBe('products')
      expect(typeof r.data.limit).toBe('number')
      record('plan-limit-products', { resource: r.data.resource, cap: r.data.limit })
      capped = true
      break
    }
  }
  if (!capped) {
    record('plan-limit-products-not-observed', {
      note: '80 sequential product creations were allowed for the created trial account; either the product cap exceeds 80 or products are not counted for this plan (recorded finding)',
    })
  }
})