import { test, expect } from '@playwright/test'
import { mkdirSync, appendFileSync } from 'node:fs'
import path from 'node:path'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi

const PROOF_DIR = path.join('e2e-reports', 'proofs')
function record(name, entry) {
  mkdirSync(PROOF_DIR, { recursive: true })
  appendFileSync(path.join(PROOF_DIR, `${name}.jsonl`), JSON.stringify(entry) + '\n', 'utf8')
}

// Scenario (f): truthful audit of the impersonation flow as the frontend drives it.
test('admin impersonates a tenant, acts, and leaves', async ({ request }) => {
  const target = accounts.pharmacyA

  const imp = await apiRequest(request, 'POST', `${api}/admin/manage/impersonate/${target.id}`, {
    token: accounts.admin.token,
  })
  expect(imp.status).toBe(200)
  const impToken = imp.data.token
  expect(impToken).toBeTruthy()

  // act as the tenant with the impersonation token (evidence of impersonated access)
  const act = await apiRequest(request, 'GET', `${api}/pharmacy/dashboard-summary`, { token: impToken })
  expect(act.status).toBe(200)

  // The frontend's "leave" button posts with whatever token the SPA currently holds:
  // while impersonating that is the impersonation token -> super.admin gate -> 403.
  const leaveAsTarget = await apiRequest(request, 'POST', `${api}/admin/manage/impersonation/leave`, {
    token: impToken, body: { admin_id: accounts.admin.id },
  })
  record('impersonation-leave-as-target', {
    status: leaveAsTarget.status,
    note: 'leave via the impersonation token hits the super.admin gate; the frontend best-effort call therefore fails unless the original admin token is used',
  })

  // The supported path: leave with the original admin token -> fresh admin token.
  const leave = await apiRequest(request, 'POST', `${api}/admin/manage/impersonation/leave`, {
    token: accounts.admin.token, body: { admin_id: accounts.admin.id },
  })
  expect(leave.status).toBe(200)
  expect(leave.data.token).toBeTruthy()
  const back = await apiRequest(request, 'GET', `${api}/user/profile`, { token: leave.data.token })
  expect(back.status).toBe(200)

  // Security probe: is the impersonation token still valid AFTER leave()?
  // leave() deletes impersonation tokens owned by the CURRENT authed user (the
  // admin), not the target, so the target's token may survive server-side.
  const reuse = await apiRequest(request, 'GET', `${api}/pharmacy/dashboard-summary`, { token: impToken })
  record('impersonation-token-after-leave', {
    stillValid: reuse.status === 200,
    status: reuse.status,
    note: 'if stillValid=true, impersonation was not fully revoked: impersonation tokens persist after leave()',
  })
})

test('an admin cannot be impersonated', async ({ request }) => {
  const imp = await apiRequest(request, 'POST', `${api}/admin/manage/impersonate/${accounts.admin.id}`, {
    token: accounts.admin.token,
  })
  expect(imp.status).toBe(422)
})

test('a tenant cannot impersonate anyone', async ({ request }) => {
  const imp = await apiRequest(request, 'POST', `${api}/admin/manage/impersonate/${accounts.pharmacyA.id}`, {
    token: accounts.pharmacyA.token,
  })
  expect(imp.status).toBeGreaterThanOrEqual(403)
})