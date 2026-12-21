import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'
import { fmtIQD } from '../../src/utils/money.js'

const API = process.env.PW_API_URL || 'http://127.0.0.1:8000'
const { accounts, stamp } = loadAccounts()

const num = (v) => Number(v)
const fixed2 = (v) => Number(num(v).toFixed(2))

test('API money fields serialize as JSON numbers, not strings', async ({ request }, testInfo) => {
  const audit = startAudit(request, { testInfo, flow: '22-numeric-api' })
  try {
    for (const user of [accounts.pharmacyA, accounts.drugStore]) {
      const existing = await apiRequest(request, 'GET', `${API}/api/clients`, { token: user.token })
      if (!existing.data.some((c) => c.name === `Numeric Client ${stamp}`)) {
        await apiRequest(request, 'POST', `${API}/api/clients`, {
          token: user.token,
          body: { name: `Numeric Client ${stamp}`, credit_limit: 1000, current_debt: 0 },
        })
      }
      const clients = await apiRequest(request, 'GET', `${API}/api/clients`, { token: user.token })
      expect(clients.ok).toBe(true)
      const mine = clients.data.find((c) => c.name === `Numeric Client ${stamp}`)
      expect(mine, 'created client must be listed').toBeTruthy()
      for (const key of ['credit_limit', 'current_debt', 'balance_due']) {
        expect(typeof mine[key], `${user.name} client.${key} type`).toBe('number')
      }
    }

    const products = await apiRequest(request, 'GET', `${API}/api/products`, { token: accounts.pharmacyA.token })
    let seededNumB = products.data.find((p) => p.barcode === `AUDNUMB${stamp}`)
    if (!seededNumB) {
      const created = await apiRequest(request, 'POST', `${API}/api/products`, {
        token: accounts.pharmacyA.token,
        body: {
          name: `Audit Numeric B ${stamp}`,
          scientific_name: `Sci Numeric B ${stamp}`,
          price: 2.75,
          quantity: 12,
          expiry_date: '2027-12-31',
          barcode: `AUDNUMB${stamp}`,
        },
      })
      expect(created.ok).toBe(true)
      seededNumB = created.data
    }
    expect(typeof seededNumB.price).toBe('number')
    expect(seededNumB.price).toBeCloseTo(2.75, 2)
    expect(typeof seededNumB.quantity).toBe('number')

    const orders = await apiRequest(request, 'GET', `${API}/api/orders`, { token: accounts.pharmacyA.token })
    for (const o of orders.data) {
      for (const key of ['total_amount', 'amount_paid', 'due_amount', 'discount_percent']) {
        if (o[key] !== null && o[key] !== undefined) {
          expect(typeof o[key], `order.${key}`).toBe('number')
        }
      }
    }
  } finally { audit.auditTime = Date.now() }
})

test('pharmacy POS cart math + discounted invoice totals in the browser DOM', async ({ page }, testInfo) => {
  let created
  const prior2 = await apiRequest(page.request, 'GET', `${API}/api/products`, { token: accounts.pharmacyA.token })
  const priorProdB2 = prior2.data.find((p) => p.barcode === `AUDNUMB2${stamp}`)
  if (priorProdB2) {
    created = { ok: true, data: priorProdB2 }
  } else {
    created = await apiRequest(page.request, 'POST', `${API}/api/products`, {
      token: accounts.pharmacyA.token,
      body: {
        name: `Audit Numeric B2 ${stamp}`,
        scientific_name: `Sci Numeric B2 ${stamp}`,
        price: 2250,
        quantity: 10,
        expiry_date: '2027-12-31',
        barcode: `AUDNUMB2${stamp}`,
      },
    })
    expect(created.ok).toBe(true)
    const inv2 = await apiRequest(page.request, 'POST', `${API}/api/pharmacy/inventory/add`, {
      token: accounts.pharmacyA.token,
      body: {
        product_id: created.data.id,
        quantity: 7,
        batch_number: `B2-${stamp}`,
        expiry_date: '2027-12-31',
        cost_price: 1,
        retail_price: 2250,
        minimum_stock_threshold: 2,
      },
    })
    expect(inv2.ok, JSON.stringify(inv2.data)).toBe(true)
  }

  const inventory = await apiRequest(page.request, 'GET', `${API}/api/products`, { token: accounts.pharmacyA.token })
  const inv = inventory.data.find((p) => p.barcode === accounts.productA.barcode)
  expect(inv, 'seed product A must exist').toBeTruthy()

  await loginViaUI(page, accounts.pharmacyA.email, accounts.pharmacyA.password)
  await page.goto('/pharmacy/pos')
  await expect(page.getByRole('heading', { name: 'نقطة البيع', exact: true }).first()).toBeVisible({ timeout: 25_000 })

  await page.getByPlaceholder('بحث بالاسم أو الباركود... (F2)').fill('Audit')
  await page.getByRole('button', { name: 'بحث', exact: true }).click()

  const groupA = page.locator('div.mb-2', { hasText: inv.name })
  const groupB = page.locator('div.mb-2', { hasText: created.data.name })
  await expect(groupA.getByRole('button').first()).toBeVisible({ timeout: 15_000 })
  await expect(groupB.getByRole('button').first()).toBeVisible({ timeout: 15_000 })

  await groupA.getByRole('button').first().click({ force: true })
  await groupB.getByRole('button').first().click({ force: true })

  // Product labels are elided in cart rows. Check both line totals, then
  // increment one quantity and verify the displayed total in IQD.
  const cartRows = page.locator('div.p-2\\.5')
  await expect(cartRows).toHaveCount(2, { timeout: 15_000 })
  const parseLine = (t) => {
    const m = t.match(/([\d,.]+)\s*د\.ع\s*[×xX]\s*(\d+)\s*=\s*([\d,.]+)\s*د\.ع/)
    expect(m, `cannot parse cart line: ${t}`).toBeTruthy()
    return { unit: Number(m[1].replaceAll(',', '')), qty: Number(m[2]), lineTotal: Number(m[3].replaceAll(',', '')) }
  }
  const otherLine = parseLine(await cartRows.nth(1).innerText())
  const cartRow = cartRows.first()
  const line = parseLine(await cartRow.innerText())
  expect(line.lineTotal).toBeCloseTo(line.unit * line.qty, 2)
  await cartRow.locator('button:has-text("+")').click({ force: true })
  const bumped = parseLine(await cartRow.innerText())
  expect(bumped.qty).toBe(line.qty + 1)
  expect(bumped.lineTotal).toBeCloseTo(bumped.unit * bumped.qty, 2)
  const st = Number((bumped.lineTotal + otherLine.lineTotal).toFixed(2))
  const total = Number((st - st * 0.15).toFixed(2))

  await page.locator('div.flex.justify-between.items-center').filter({ hasText: 'الخصم' }).locator('input').fill('15')
  const totalEl = page.locator('span.text-2xl.font-black')
  await expect(totalEl).toHaveText(fmtIQD(total))
  testInfo.attach('discounted-total', { body: `expected=${fmtIQD(total)} shown=${await totalEl.textContent()}`, contentType: 'text/plain' })

  await page.getByRole('button', { name: 'نقدي', exact: true }).click()
  await page.getByPlaceholder(/المبلغ المدفوع/).fill(String(total))

  const [popup] = await Promise.all([
    page.waitForEvent('popup', { timeout: 20_000 }),
    page.getByRole('button', { name: /إتمام البيع/ }).click(),
  ])
  await expect(page.getByText('تمت عملية البيع بنجاح')).toBeVisible({ timeout: 25_000 })

  await popup.waitForLoadState('domcontentloaded').catch(() => {})
  await page.waitForTimeout(1200)
  const popupText = await popup.evaluate(() => document.body.innerText).catch(() => '')
  const invoiceText = popupText.replace(/\s+/g, ' ')
  expect(invoiceText).toContain(fmtIQD(total))
  const expectedDiscount = Number((st * 0.15).toFixed(2))
  expect(invoiceText).toContain(`-${fmtIQD(expectedDiscount)}`)
  testInfo.attach('discounted-invoice', { body: invoiceText.slice(0, 600), contentType: 'text/plain' })
  await page.screenshot({ path: `e2e-reports/per-test/${testInfo.testId.replace(/[^\w-]+/g, '_')}__pos-discount-invoice.png`, fullPage: true }).catch(() => {})
})

test('debt partial payment: numbers cross-checked against the API in the browser', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '22-debt-partial' })
  try {
    const productDS = await apiRequest(page.request, 'GET', `${API}/api/products`, { token: accounts.drugStore.token })
    const prod = productDS.data.find((p) => p.barcode === accounts.productDS.barcode)
    expect(prod, 'seed product D must exist').toBeTruthy()
    const price = num(prod.price)

    let clientData
    const priorC = await apiRequest(page.request, 'GET', `${API}/api/clients`, { token: accounts.drugStore.token })
    const priorClient = priorC.data.find((c) => c.name === `Debt Client ${stamp}`)
    if (priorClient) {
      clientData = priorClient
    } else {
      const client = await apiRequest(page.request, 'POST', `${API}/api/clients`, {
        token: accounts.drugStore.token,
        body: { name: `Debt Client ${stamp}`, credit_limit: 500, current_debt: 0 },
      })
      expect(client.ok).toBe(true)
      clientData = client.data
    }

    const priorS = await apiRequest(page.request, 'GET', `${API}/api/admin/users`, { token: accounts.drugStore.token })
    let supplierData = priorS.data.find((u) => u.email === `sup.num.${stamp}@dawmak-audit.test`)
    if (!supplierData) {
      const supplier = await apiRequest(page.request, 'POST', `${API}/api/admin/users`, {
        token: accounts.drugStore.token,
        body: {
          name: `Numeric Supplier ${stamp}`,
          email: `sup.num.${stamp}@dawmak-audit.test`,
          password: 'SupplierQA1!x',
          role: 'supplier',
        },
      })
      expect(supplier.ok, JSON.stringify(supplier.data)).toBe(true)
      supplierData = supplier.data
    }

    // Reuse an existing unpaid order debt so repeated runs stay deterministic.
    const priorOrderDebts = await apiRequest(page.request, 'GET', `${API}/api/debts/orders`, { token: accounts.drugStore.token })
    const priorOrderDebt = [...priorOrderDebts.data]
      .filter((d) => d.client_id === clientData.id && Number(d.amount) > 0)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
    if (!priorOrderDebt) {
      const order = await apiRequest(page.request, 'POST', `${API}/api/orders`, {
        token: accounts.drugStore.token,
        body: {
          // The product and client belong to this drug-store owner. The
          // subordinate supplier account is not the product owner.
          drug_store_id: accounts.drugStore.id,
          items: [{ product_id: prod.id, quantity: 2, price }],
          client_id: clientData.id,
          supplier_id: supplierData.id,
          payment_method: 'credit',
        },
      })
      expect(order.ok, JSON.stringify(order.data)).toBe(true)
    }

    const orderDebts = await apiRequest(page.request, 'GET', `${API}/api/debts/orders`, { token: accounts.drugStore.token })
    const debt = [...orderDebts.data]
      .filter((d) => d.client_id === clientData.id && Number(d.amount) > 0)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
    expect(debt, 'order debt must be returned from debts/orders').toBeTruthy()
    expect(typeof debt.amount).toBe('number')
    expect(typeof debt.total_amount).toBe('number')
    const due = Number(debt.amount)

    await loginViaUI(page, accounts.drugStore.email, accounts.drugStore.password)
    await page.goto('/debt')
    await expect(page.getByRole('heading', { name: 'إدارة الديون' })).toBeVisible({ timeout: 25_000 })
    // Make sure the debt lists finish loading after auth has populated the app
    // token. The first route paint can race the three parallel list requests.
    await page.reload()
    await expect(page.getByRole('heading', { name: 'إدارة الديون' })).toBeVisible({ timeout: 25_000 })

    const pre = await apiRequest(page.request, 'GET', `${API}/api/clients`, { token: accounts.drugStore.token })
    const preClient = pre.data.find((c) => c.id === clientData.id)
    expect(typeof preClient.current_debt).toBe('number')
    const preDebt = Number(preClient.current_debt)
    expect(preDebt).toBeGreaterThanOrEqual(fixed2(due - 0.01))

    const row = page.getByRole('row', { name: new RegExp(clientData.name) }).first()
    await expect(row).toBeVisible({ timeout: 20_000 })
    const preQtyText = await row.textContent()
    expect(preQtyText).toContain('د.ع')
    audit.debtRowBefore = preQtyText.replace(/\s+/g, ' ').slice(0, 200)

    await row.getByRole('button', { name: 'دفع', exact: true }).click()
    const modal = page.locator('.fixed.inset-0.z-50').last()
    await expect(modal.getByText('تسجيل دفع')).toBeVisible()

    // Derive the IQD rate the UI uses from its own rendered "amount due" digits
    // (first "د.ع" run in the modal is the due summary).
    const dueDigits = (t) => Number(String(t).replace(/[^\d]/g, '').replace(/^0+(?=\d)/, ''))
    const iqdDue = dueDigits(await modal.getByText('د.ع').first().textContent())
    const rate = iqdDue / due
    expect(Number.isFinite(rate) && rate > 0).toBe(true)

    // Pay ~half the due amount (in IQD) so the payment stays below the debt regardless of the rate.
    const iqdPaid = Math.round(iqdDue * 0.5)
    await modal.locator('input[type="number"]').fill(String(iqdPaid))
    const hint = await modal.locator('p.text-xs.text-gray-400').first().textContent().catch(() => null)
    const hintMatch = hint?.match(/[\$](\d+(?:\.\d+)?)/)
    const usdPaid = hintMatch ? Number(hintMatch[1]) : fixed2(iqdPaid / rate)
    audit.usdPaidFromHint = hintMatch ? Number(hintMatch[1]) : null

    const liveTextP = modal.getByText(/المتبقي بعد الدفع/)
    let liveText = null
    if (await liveTextP.count()) {
      liveText = await liveTextP.first().textContent()
      const liveIqd = dueDigits(liveText)
      if (liveIqd > 0) {
        expect(Math.abs(liveIqd - Math.round((due - usdPaid) * rate))).toBeLessThanOrEqual(1)
      }
    }
    audit.derivedRate = rate
    audit.liveRemainingBeforeSubmit = liveText

    await modal.getByRole('button', { name: 'تأكيد الدفع' }).click()
    await expect(modal).toBeHidden({ timeout: 25_000 })

    const after = await apiRequest(page.request, 'GET', `${API}/api/clients`, { token: accounts.drugStore.token })
    const mine = after.data.find((c) => c.id === clientData.id)
    expect(mine, 'client must still exist').toBeTruthy()
    expect(typeof mine.current_debt).toBe('number')
    expect(mine.current_debt).toBeCloseTo(fixed2(preDebt - usdPaid), 2)

    const afterOrders = await apiRequest(page.request, 'GET', `${API}/api/debts/orders`, { token: accounts.drugStore.token })
    const debtAfter = [...afterOrders.data]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .find((d) => d.client_id === clientData.id)
    expect(debtAfter).toBeTruthy()
    expect(debtAfter.amount).toBeGreaterThanOrEqual(0)
    audit.clientDebtAfter = mine.current_debt
    await audit.screenshot('debt-partial-payment')
  } finally { await audit.end() }
})
