import { test, expect } from '@playwright/test'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi

// Scenario (j): a pharmacy creates an employee (cashier) with parent_id set to
// the pharmacy; the employee logs in under that identity.
test('pharmacy spawns a cashier with parent_id and it inherits permissions', async ({ request }) => {
  const phA = accounts.pharmacyA
  const stamp = Date.now().toString(36)
  const email = `cashier.${stamp}@dawmak-audit.test`

  const created = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: phA.token,
    body: { name: 'QA Cashier', email, password: 'Cashier-pass-123!', role: 'cashier' },
  })
  expect(created.status).toBe(201)
  expect(created.data.role).toBe('cashier')
  expect(created.data.parent_id).toBe(phA.id)

  const login = await apiRequest(request, 'POST', `${api}/login`, {
    body: { email, password: 'Cashier-pass-123!' },
  })
  expect(login.status).toBe(200)
  expect(login.data.user.id).toBe(created.data.id)

  // the cashier token is accepted on the pharmacy-facing data endpoints
  const products = await apiRequest(request, 'GET', `${api}/products`, { token: login.data.token })
  expect(products.status).toBe(200)

  // the pharmacy sees the cashier in its own staff list only (parent scoping)
  const staff = await apiRequest(request, 'GET', `${api}/admin/users`, { token: phA.token })
  expect(staff.status).toBe(200)
  expect(JSON.stringify(staff.data)).toContain(email)
})

// Scenario (j): employee email uniqueness is enforced server-side.
test('duplicate employee email is rejected', async ({ request }) => {
  const stamp = Date.now().toString(36)
  const email = `dup.${stamp}@dawmak-audit.test`
  const first = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: accounts.pharmacyA.token,
    body: { name: 'Dup One', email, password: 'Cashier-pass-123!', role: 'cashier' },
  })
  expect(first.status).toBe(201)

  const dup = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: accounts.pharmacyA.token,
    body: { name: 'Dup Two', email, password: 'Cashier-pass-123!', role: 'cashier' },
  })
  expect(dup.status).toBe(422)
})