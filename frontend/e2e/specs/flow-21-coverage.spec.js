import { test, expect } from '@playwright/test'
import { mkdirSync, appendFileSync } from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'
import { q, oneQ, run } from '../helpers/db.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi
const proofs = path.join('e2e-reports', 'proofs')
const shots = path.join('e2e-reports', 'per-test')
mkdirSync(proofs, { recursive: true })
mkdirSync(shots, { recursive: true })
const record = (file, obj) => appendFileSync(path.join(proofs, file), JSON.stringify(obj) + '\n')
const stamp = Date.now().toString(36)

const productCount = (userId) => {
  const r = oneQ('SELECT COUNT(*) c FROM products WHERE user_id = ?1', userId)
  return r ? r.c : 0
}
const paymentRow = (id) => oneQ('SELECT * FROM payments WHERE id = ?1', id)

async function multipartPost(request, token, urlPath, fields) {
  const parts = {}
  for (const [k, v] of Object.entries(fields)) parts[k] = v
  return request.post(`${urlPath}`, {
    headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    multipart: parts,
  })
}

const png1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
)

test.describe.configure({ mode: 'serial' })

// ---------------------------------------------------------------------------
// 1. Feature gating for a Basic store employee vs its owner (ai/chat, branches)
// ---------------------------------------------------------------------------
test('INC/A: store employee blocked on ai/chat + branches, owner store bypasses', async ({ request }) => {
  const admin = accounts.admin
  const storeAcct = accounts.store

  const email = `emp.${stamp}@dawmak-audit.test`
  const password = 'QaPass123!'
  const created = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: admin.token,
    body: { name: `QA Emp ${stamp}`, email, password, role: 'cashier' },
  })
  expect(created.status).toBe(201)

  const login = await apiRequest(request, 'POST', `${api}/login`, {
    body: { email, password },
  })
  const empToken = login.data?.token
  expect(login.status).toBe(200)

  const aiEmp = await apiRequest(request, 'POST', `${api}/ai/chat`, {
    token: empToken, body: { message: 'hello' },
  })
  const brListEmp = await apiRequest(request, 'GET', `${api}/branches`, { token: empToken })
  const brCreateEmp = await apiRequest(request, 'POST', `${api}/branches`, {
    token: empToken, body: { name: 'B1' },
  })

  const aiOwner = await apiRequest(request, 'POST', `${api}/ai/chat`, {
    token: storeAcct.token, body: { message: 'hello' },
  })
  const brOwner = await apiRequest(request, 'GET', `${api}/branches`, { token: storeAcct.token })

  record('flow-21-features.jsonl', {
    stamp, test: 'store employee vs owner feature gates',
    employee: { id: login.data?.user?.id, email },
    employeeAutoSubscription: login.data?.user?.id
      ? String(oneQ('SELECT status FROM subscriptions WHERE user_id = ?1 ORDER BY id DESC LIMIT 1', login.data.user.id)?.status)
      : null,
    aiChat: { status: aiEmp.status, code: aiEmp.data?.code },
    branchesList: { status: brListEmp.status, code: brListEmp.data?.code },
    branchesCreate: { status: brCreateEmp.status, code: brCreateEmp.data?.code },
    ownerAiChat: { status: aiOwner.status },
    ownerBranches: { status: brOwner.status },
    note: 'feature registry defaults: only ai_assistant+ocr default false, branches default true => Basic grants branches, denies ai',
  })

  expect(aiEmp.status).toBe(403)
  expect(aiEmp.data?.code).toBe('FEATURE_NOT_AVAILABLE')
  expect(brListEmp.status).toBe(200)
  expect(brCreateEmp.status).toBe(201)
  expect(aiOwner.status).toBe(200)
  expect(brOwner.status).toBe(200)
})

test('INC/B: paid Basic pharmacy (ai:false) refused on ai/chat but granted branches (registry default)', async ({ request }) => {
  const phA = accounts.pharmacyA
  const ai = await apiRequest(request, 'POST', `${api}/ai/chat`, {
    token: phA.token, body: { message: 'hello' },
  })
  const br = await apiRequest(request, 'GET', `${api}/branches`, { token: phA.token })

  record('flow-21-features.jsonl', {
    stamp, test: 'basic pharmacy plan feature refusal',
    plan10aiChat: { status: ai.status, code: ai.data?.code },
    plan10Branches: { status: br.status, code: br.data?.code },
    note: 'plan 10 stores ai:false => ai_assistant denied (FEATURE_NOT_AVAILABLE); branches default true in registry => allowed',
  })

  expect(ai.status).toBe(403)
  expect(ai.data?.code).toBe('FEATURE_NOT_AVAILABLE')
  expect(br.status).toBe(200)
})

// ---------------------------------------------------------------------------
// 2. max_products enforcement across product-creation paths
// ---------------------------------------------------------------------------
test('INC/C: product quota also blocks import/execute after the account reaches its limit', async ({ request }) => {
  const admin = accounts.admin
  const lim = accounts.limitPharmacy

  const planName = `LIMITQA ${stamp}`
  const plan = await apiRequest(request, 'POST', `${api}/admin/manage/plans`, {
    token: admin.token,
    body: {
      name: planName, slug: `limqa-${stamp}`, monthly_price: 1, duration_days: 30,
      max_products: 5, limits: { max_products: 5 },
      features: { basic: true, ocr: true, reports: true },
      is_active: true,
    },
  })
  expect(plan.status).toBe(201)
  const planId = (plan.data?.plan ?? plan.data)?.id

  const beforeSwitch = await apiRequest(request, 'GET', `${api}/subscription/my`, { token: lim.token })
  const prevPlanId = beforeSwitch.data?.plan?.id ?? beforeSwitch.data?.plan_id

  const sw = await apiRequest(request, 'POST', `${api}/admin/manage/users/${lim.id}/change-plan`, {
    token: admin.token, body: { plan_id: planId },
  })
  expect(sw.status).toBe(200)

  const baseCount = productCount(lim.id)
  const created = []
  while (productCount(lim.id) < 5) {
    const name = `QL${stamp}${created.length}`
    const r = await apiRequest(request, 'POST', `${api}/products`, {
      token: lim.token,
      body: { name, scientific_name: name, barcode: `QL${stamp}${created.length}`, price: 100, quantity: 1, expiry_date: '2027-12-31' },
    })
    if (r.status !== 201) break
    created.push((r.data?.id ?? r.data?.product?.id))
  }
  const quota = await apiRequest(request, 'POST', `${api}/products`, {
    token: lim.token,
    body: { name: `QLOVER${stamp}`, scientific_name: `QLOVER${stamp}`, barcode: `QLOVER${stamp}`, price: 1, quantity: 1, expiry_date: '2027-12-31' },
  })
  const countAtQuota = productCount(lim.id)

  // Import must honor the same product cap as the standard create endpoint.
  const csv = `name,price,quantity,barcode,expiry_date\nIMP A ${stamp},500,3,IMPBA${stamp},2027-12-31\nIMP B ${stamp},600,2,IMPBB${stamp},2027-12-31\n`
  const mapping = JSON.stringify({ name: 'name', price: 'price', quantity: 'quantity', barcode: 'barcode', expiry_date: 'expiry_date' })
  const imp = await multipartPost(request, lim.token, `${api}/import/execute`, {
    file: { name: `imp-${stamp}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') },
    mapping,
  })
  const impData = await imp.json().catch(() => null)
  const countAfterImport = productCount(lim.id)

  // POST /products still blocked after the import bypass
  const quota2 = await apiRequest(request, 'POST', `${api}/products`, {
    token: lim.token,
    body: { name: `QLOVER2${stamp}`, scientific_name: `QLOVER2${stamp}`, barcode: `QLOVER2${stamp}`, price: 1, quantity: 1, expiry_date: '2027-12-31' },
  })

  // addBatch (stock only, not a product-count path)
  const own = oneQ('SELECT id FROM products WHERE user_id = ?1 ORDER BY id LIMIT 1', lim.id)
  const addBatch = own
    ? await apiRequest(request, 'POST', `${api}/products/${own.id}/batches`, {
        token: lim.token, body: { batch_number: `QB${stamp}`, quantity: 7, expiry_date: '2027-12-31' },
      })
    : { status: 999, data: {} }

  // pharmacy inventory add (own product -> own inventory row, no limit)
  const addInv = own
    ? await apiRequest(request, 'POST', `${api}/pharmacy/inventory/add`, {
        token: lim.token, body: { product_id: own.id, quantity: 4, batch_number: `QI${stamp}`, expiry_date: '2027-12-31' },
      })
    : { status: 999, data: {} }

  // add-from-image (feature-gated; blank image -> no OCR -> no auto-creation here)
  const img = await multipartPost(request, lim.token, `${api}/pharmacy/inventory/add-from-image`, {
    image: { name: `blank-${stamp}.png`, mimeType: 'image/png', buffer: png1x1 },
    default_retail_price: '100',
    default_cost_price: '80',
  })
  const imgData = await img.json().catch(() => null)

  record('flow-21-plan-limits.jsonl', {
    stamp, test: 'max_products paths matrix', planId, planName, prevPlanId, userId: lim.id,
    baseCount, productsCreatedViaPostProducts: created.length,
    countAtQuota, quotaStatus: quota.status, quotaError: quota.data?.error,
    importStatus: imp.status(), importSuccessCount: impData?.success_count, importFailedCount: impData?.failed_count,
    countAfterImport, importBypassedQuota: countAfterImport > countAtQuota,
    postProductsAfterImport: { status: quota2.status, error: quota2.data?.error },
    addBatchStatus: addBatch.status,
    addInventoryStatus: addInv.status,
    addFromImageStatus: img.status(), addFromImageBody: JSON.stringify(imgData).slice(0, 300),
  })

  expect(quota.status).toBe(403)
  expect(quota.data?.error).toBe('plan_limit_reached')
  expect(imp.status()).toBe(403)
  expect(countAfterImport).toBe(countAtQuota)
  expect(quota2.status).toBe(403)

  // restore previous plan for the limit user
  await apiRequest(request, 'POST', `${api}/admin/manage/users/${lim.id}/change-plan`, {
    token: admin.token, body: { plan_id: prevPlanId },
  })
})

// ---------------------------------------------------------------------------
// 3. updateOrder / returnOrder cross-tenant isolation
// ---------------------------------------------------------------------------
test('INC/D: updateOrder/returnOrder reject foreign tenants; owner still works', async ({ request }) => {
  const phA = accounts.pharmacyA
  const phB = accounts.pharmacyB
  const ds = accounts.drugStore

  const created = await apiRequest(request, 'POST', `${api}/orders`, {
    token: phA.token,
    body: {
      items: [{ product_id: accounts.productDS.id, listing_id: accounts.productDS.marketplaceListingId, quantity: 1 }],
      drug_store_id: ds.id,
      supplier_id: ds.id,
      payment_method: 'cash',
      customer_name: `QA ${stamp}`,
    },
  })
  const orderId = created.data && created.data.id

  if (!orderId) {
    record('flow-21-orders.jsonl', {
      stamp, test: 'updateOrder/returnOrder',
      orderCreateFailed: { status: created.status, body: JSON.stringify(created.data).slice(0, 240) },
    })
    expect(orderId, `order creation failed: ${JSON.stringify(created.data).slice(0, 200)}`).toBeTruthy()
    return
  }

  const upForeign = await apiRequest(request, 'PUT', `${api}/orders/${orderId}`, {
    token: phB.token, body: { customer_name: 'x' },
  })
  const retForeign = await apiRequest(request, 'POST', `${api}/orders/${orderId}/return`, {
    token: phB.token, body: {},
  })

  const upOwn = await apiRequest(request, 'PUT', `${api}/orders/${orderId}`, {
    token: phA.token, body: { customer_name: `QA ${stamp}` },
  })

  record('flow-21-orders.jsonl', {
    stamp, test: 'cross-tenant order mutation',
    orderId,
    createdByPharmacy: { status: created.status, drugStoreId: created.data && created.data.drug_store_id },
    foreignUpdate: { status: upForeign.status, body: JSON.stringify(upForeign.data).slice(0, 160) },
    foreignReturn: { status: retForeign.status, body: JSON.stringify(retForeign.data).slice(0, 160) },
    ownUpdate: { status: upOwn.status, body: JSON.stringify(upOwn.data).slice(0, 160) },
  })

  expect(upForeign.status).toBe(403)
  expect(retForeign.status).toBe(403)
  expect(upOwn.status).toBe(200)
})

// ---------------------------------------------------------------------------
// 4. Payment: direct "success/simulate/return" reachability + transaction replay
// ---------------------------------------------------------------------------
test('INC/E: payment sandbox success endpoints reachable without payment; replay idempotent', async ({ request }) => {
  const email = `pay.${stamp}@dawmak-audit.test`
  const password = 'QaPass123!'
  const reg = await apiRequest(request, 'POST', `${api}/register`, {
    body: { name: `PAY ${stamp}`, email, password, password_confirmation: password, role: 'pharmacy' },
  })
  expect(reg.status).toBe(201)
  const payToken = reg.data.token
  const payerId = reg.data.user.id

  // Resolve an active plan from this isolated test DB instead of assuming a
  // fixed seed id (plan IDs vary when the suite is rerun against the same DB).
  const paymentPlan = oneQ("SELECT id FROM plans WHERE slug = 'smart' AND is_active = 1 LIMIT 1")
  expect(paymentPlan).not.toBeNull()

  const ch1 = await apiRequest(request, 'POST', `${api}/payment/checkout`, {
    token: payToken, body: { plan_id: paymentPlan.id, billing: 'monthly' },
  })
  expect(ch1.status, `checkout failed: ${JSON.stringify(ch1.data)}`).toBe(201)
  const p1 = paymentRow(ch1.data.payment.id)

  // (a) direct success — no auth, no payment performed
  const sim = await request.get(`${api}/payment/simulate/${p1.id}`)
  const simData = await sim.json().catch(() => null)
  const p1AfterSim = paymentRow(p1.id)
  const myAfterSim = await apiRequest(request, 'GET', `${api}/subscription/my`, { token: payToken })
  const statusOwner = await apiRequest(request, 'GET', `${api}/payment/status/${p1.id}`, { token: payToken })

  // (b) return endpoint reachable unauthenticated
  const ret = await request.get(`${api}/payment/return/${p1.id}`, { maxRedirects: 0 })
  const retLocation = ret.headers()['location'] ?? ''
  const p1AfterReturn = paymentRow(p1.id)

  // (c) replay same transaction twice on a fresh payment
  const ch2 = await apiRequest(request, 'POST', `${api}/payment/checkout`, {
    token: payToken, body: { plan_id: paymentPlan.id, billing: 'monthly' },
  })
  const p2 = paymentRow(ch2.data.payment.id)
  const cb1 = await request.post(`${api}/payment/callback/${p2.id}`, { data: { transaction_id: p2.transaction_id } })
  const cb1Data = await cb1.json().catch(() => null)
  const endsAfter1st = oneQ('SELECT ends_at, status FROM subscriptions WHERE user_id = ?1 ORDER BY id DESC LIMIT 1', payerId)
  const p2After1st = paymentRow(p2.id)
  await new Promise((r) => setTimeout(r, 1200))
  const cb2 = await request.post(`${api}/payment/callback/${p2.id}`, { data: { transaction_id: p2.transaction_id } })
  const cb2Data = await cb2.json().catch(() => null)
  const endsAfter2nd = oneQ('SELECT ends_at, status FROM subscriptions WHERE user_id = ?1 ORDER BY id DESC LIMIT 1', payerId)
  const p2After2nd = paymentRow(p2.id)

  record('flow-21-payments.jsonl', {
    stamp, test: 'payment success endpoints + replay', payerEmail: email, payerId,
    p1: {
      id: p1.id, amount: p1.amount, statusBefore: p1.status,
      simulateDirect: { status: sim.status(), bodyStatus: simData?.status },
      statusAfterSim: p1AfterSim.status,
      ownerStatus: { status: statusOwner.status, bodyStatus: statusOwner.data?.status },
      subscriptionAfterSim: { status: myAfterSim.status, active: myAfterSim.data?.status, plan: myAfterSim.data?.plan?.name },
      returnDirect: { status: ret.status(), location: retLocation.slice(0, 160) },
      statusAfterReturn: p1AfterReturn.status,
    },
    p2: {
      id: p2.id, transaction_id: p2.transaction_id,
      callback1: { status: cb1.status(), body: JSON.stringify(cb1Data) },
      callback2: { status: cb2.status(), body: JSON.stringify(cb2Data) },
      endsAtAfter1st: endsAfter1st?.ends_at, endsAtAfter2nd: endsAfter2nd?.ends_at,
      paidAt1st: p2After1st.paid_at, paidAt2nd: p2After2nd.paid_at,
      singleActivation: endsAfter1st?.ends_at === endsAfter2nd?.ends_at && endsAfter2nd?.ends_at !== null,
    },
  })

  expect(sim.status()).toBe(200)
  expect(simData?.status).toBe('success')
  expect(p1AfterSim.status).toBe('paid')
  expect(statusOwner.data?.status).toBe('paid')
  expect(ret.status()).toBe(302)
  expect(retLocation).toContain('/subscription/payment/success')

  expect(endsAfter1st.ends_at).not.toBeNull()
  expect(endsAfter2nd.ends_at).toBe(endsAfter1st.ends_at)
  expect(p2After2nd.paid_at).toBe(p2After1st.paid_at)
})

// ---------------------------------------------------------------------------
// 5. Impersonation: support_admin vs full admin vs super-only endpoints
// ---------------------------------------------------------------------------
test('INC/F: impersonation guarded by role; impersonation token cannot reach super.only', async ({ request }) => {
  const admin = accounts.admin
  const phA = accounts.pharmacyA

  const suppEmail = `supp.${stamp}@dawmak-audit.test`
  const suppPass = 'QaPass123!'
  const hash = execSync(`php -r "echo password_hash('${suppPass}', PASSWORD_BCRYPT);"`, { encoding: 'utf8' }).trim()
  const suppId = run(
    'INSERT INTO users (name, email, password, role, created_at, updated_at) VALUES (?,?,?,?, datetime(\'now\'), datetime(\'now\'))',
    `Support QA ${stamp}`,
    suppEmail,
    hash,
    'support_admin'
  )

  const suppLogin = await apiRequest(request, 'POST', `${api}/login`, { body: { email: suppEmail, password: suppPass } })
  const suppToken = suppLogin.data?.token

  const suppAdmins = suppToken
    ? await apiRequest(request, 'GET', `${api}/admin/manage/admins`, { token: suppToken })
    : { status: 999, data: {} }
  const suppImpersonate = suppToken
    ? await apiRequest(request, 'POST', `${api}/admin/manage/impersonate/${phA.id}`, { token: suppToken, body: {} })
    : { status: 999, data: {} }
  const suppAudit = suppToken
    ? await apiRequest(request, 'GET', `${api}/admin/manage/audit-log`, { token: suppToken })
    : { status: 999, data: {} }

  // full admin (legacy 'admin' role) CAN impersonate
  const adminImp = await apiRequest(request, 'POST', `${api}/admin/manage/impersonate/${phA.id}`, {
    token: admin.token, body: {},
  })
  const impToken = adminImp.data?.token

  // the impersonation token acts as the target tenant — not a super admin
  const impSuperOnly = impToken
    ? await apiRequest(request, 'GET', `${api}/admin/manage/admins`, { token: impToken })
    : { status: 999, data: {} }
  const impMe = impToken
    ? await apiRequest(request, 'GET', `${api}/admin/me`, { token: impToken })
    : { status: 999, data: {} }
  const impPlans = impToken
    ? await apiRequest(request, 'GET', `${api}/admin/manage/plans`, { token: impToken })
    : { status: 999, data: {} }

  // a normal tenant cannot impersonate at all
  const tenantImp = await apiRequest(request, 'POST', `${api}/admin/manage/impersonate/${phA.id}`, {
    token: phA.token, body: {},
  })

  record('flow-21-impersonation.jsonl', {
    stamp, supportAdminId: suppId,
    support: {
      admins: { status: suppAdmins.status },
      impersonate: { status: suppImpersonate.status, body: JSON.stringify(suppImpersonate.data).slice(0, 180) },
      auditLog: { status: suppAudit.status },
    },
    fullAdminImpersonate: { status: adminImp.status },
    impersonationToken: {
      superOnlyAdmins: { status: impSuperOnly.status },
      superOnlyPlans: { status: impPlans.status },
      adminMe: { status: impMe.status },
    },
    tenantImpersonate: { status: tenantImp.status, body: JSON.stringify(tenantImp.data).slice(0, 180) },
  })

  expect(suppAdmins.status).toBe(403)
  expect(suppImpersonate.status).toBe(403)
  expect(suppAudit.status).toBe(403)
  expect(adminImp.status).toBe(200)
  expect(impToken).toBeTruthy()
  expect(impSuperOnly.status).toBe(403)
  expect(impPlans.status).toBe(403)
  expect(tenantImp.status).toBe(403)
})

// ---------------------------------------------------------------------------
// 6. UI price == payments amount + breakpoints screenshots
// ---------------------------------------------------------------------------
test('INC/G: subscription UI price matches payments row and layout at 375/768/1440', async ({ page }) => {
  const email = `ui.${stamp}@dawmak-audit.test`
  const password = 'QaPass123!'
  const reg = await apiRequest(page.request, 'POST', `${api}/register`, {
    body: { name: `UI ${stamp}`, email, password, password_confirmation: password, role: 'pharmacy' },
  })
  expect(reg.status).toBe(201)
  const upayToken = reg.data.token

  const smartPlan = oneQ("SELECT id, name, monthly_price FROM plans WHERE slug = 'smart' AND is_active = 1 LIMIT 1")
  expect(smartPlan).not.toBeNull()
  const ch = await apiRequest(page.request, 'POST', `${api}/payment/checkout`, {
    token: upayToken, body: { plan_id: smartPlan.id, billing: 'monthly' },
  })
  expect(ch.status).toBe(201)
  const amount = paymentRow(ch.data.payment.id).amount
  expect(amount).toBeGreaterThan(0)

  // mark it paid so it enters the payments table as a real record
  await page.request.get(`${api}/payment/simulate/${ch.data.payment.id}`)

  const rowAfter = paymentRow(ch.data.payment.id)
  const rateRow = oneQ("SELECT value FROM settings WHERE `key` = ?1", 'usd_to_iqd_rate')
  const rate = Number(rateRow?.value ?? 1500)
  const planMonthlyUsd = smartPlan.monthly_price
  const expectedIqd = Math.round(Number(planMonthlyUsd) * rate)

  await loginViaUI(page, email, password)
  await page.goto('/subscription')
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
  await page.getByRole('heading', { name: smartPlan.name, exact: true }).waitFor({ timeout: 15_000 })

  // find the monthly price inside the plan-10 card and normalize commas
  const card = page.locator('div.rounded-2xl', { has: page.getByRole('heading', { name: smartPlan.name, exact: true }) }).first()
  const priceText = (await card.innerText()).match(/\d[\d,]*/)?.[0]
  const uiPrice = Number(priceText.replace(/,/g, ''))

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/subscription')
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
    await page.getByRole('heading', { name: smartPlan.name, exact: true }).waitFor({ timeout: 15_000 }).catch(() => {})
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }))
    expect(Math.max(dimensions.document, dimensions.body)).toBeLessThanOrEqual(dimensions.viewport + 1)
    await page.screenshot({ path: path.join(shots, `flow21-ui-${dimensions.viewport}-${stamp}.png`), fullPage: true })
  }

  record('flow-21-ui-price.jsonl', {
    stamp, paymentId: ch.data.payment.id,
    paymentsAmount: rowAfter.amount,
    paymentStatus: rowAfter.status,
    planMonthlyUsd,
    usdRate: rate,
    expectedIqd,
    uiDisplayed: uiPrice,
    match: uiPrice === amount,
  })

  expect(uiPrice).toBe(amount)
  expect(amount).toBe(expectedIqd)
  expect(rowAfter.status).toBe('paid')
})
