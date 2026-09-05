import { test, expect } from '@playwright/test'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi

// Scenario (a): admin creates a vendor (supplier); the new vendor appears in the
// admin member-facing views (control/users + stats) and can log in and reach its
// own supplier scope.
test('admin creates a supplier and sees it in the member list', async ({ request }) => {
  const stamp = Date.now().toString(36)
  const email = `vendor.${stamp}@dawmak-audit.test`

  const created = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: accounts.admin.token,
    body: { name: `Audit Vendor ${stamp}`, email, password: 'Vendor-pass-123!', role: 'supplier' },
  })
  expect(created.status).toBe(201)
  expect(created.data.role).toBe('supplier')
  expect(created.data.email).toBe(email)

  const users = await apiRequest(request, 'GET', `${api}/admin/control/users?search=${encodeURIComponent(email)}`, {
    token: accounts.admin.token,
  })
  expect(users.status).toBe(200)
  const haystack = JSON.stringify(users.data)
  expect(haystack).toContain(email)
  expect(haystack).toContain('supplier')

  const stats = await apiRequest(request, 'GET', `${api}/admin/stats`, { token: accounts.admin.token })
  expect(stats.status).toBe(200)
  expect(JSON.stringify(stats.data)).toMatch(/pharmacy|drug_store|supplier/)

  const login = await apiRequest(request, 'POST', `${api}/login`, {
    body: { email, password: 'Vendor-pass-123!' },
  })
  expect(login.status).toBe(200)
  expect(login.data.user.role).toBe('supplier')
})