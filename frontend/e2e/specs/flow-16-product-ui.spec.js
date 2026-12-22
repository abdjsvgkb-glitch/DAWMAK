import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'

const __cfg = loadAccounts()
const { accounts } = __cfg
const api = __cfg.backendApi

// Scenario (h): product lifecycle. The pharmacy inventory UI renders real data
// and offers a search-by-name path; creation/edits/batches are enforced by the API.
test('pharmacy inventory UI renders seeded product from the backend', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '16-product-ui' })
  const phA = accounts.pharmacyA

  await loginViaUI(page, phA.email, phA.password)
  await page.goto('/pharmacy/inventory')
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})

  await expect(page.getByText(/Audit Capsule A/).first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByPlaceholder(/اسم المنتج|الباركود/i).first()).toBeVisible({ timeout: 15_000 })
  await audit.screenshot('pharmacy-inventory')

  // search box narrows the same table
  const search = page.getByPlaceholder(/اسم المنتج|الباركود/i).first()
  await search.fill('Audit Capsule A')
  await page.getByRole('button', { name: /بحث/i }).first().click()
  await page.waitForTimeout(800)
  await audit.screenshot('pharmacy-inventory-search')
  await audit.end()
})

// Scenario (h): create product + batch via API, then confirm it renders in the UI.
test('product + batch created via API appear in the pharmacy inventory UI', async ({ page, request }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '16-product-ui' })
  const phA = accounts.pharmacyA
  const stamp = Date.now().toString(36)
  const name = `UI Product ${stamp}`

  const created = await apiRequest(request, 'POST', `${api}/products`, {
    token: phA.token,
    body: {
      name, barcode: `UIP${stamp}`, price: 2500,
      scientific_name: `QASci ${stamp}`, quantity: 10, expiry_date: '2027-12-31',
    },
  })
  expect(created.status).toBe(201)
  const productId = created.data.id ?? created.data.product?.id

  const batch = await apiRequest(request, 'POST', `${api}/products/${productId}/batches`, {
    token: phA.token,
    body: { quantity: 5, expiry_date: '2027-12-31', cost: 800, batch_number: `UIB${stamp}` },
  })
  expect(batch.status).toBe(201)

  const linked = await apiRequest(request, 'POST', `${api}/pharmacy/inventory/add`, {
    token: phA.token,
    body: { product_id: productId, quantity: 5, batch_number: `UIB${stamp}`, expiry_date: '2027-12-31' },
  })
  expect(linked.status).toBe(201)

  await loginViaUI(page, phA.email, phA.password)
  await page.goto('/pharmacy/inventory')
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
  await page.getByPlaceholder(/اسم المنتج|الباركود/i).first().fill(name)
  await page.getByRole('button', { name: /بحث/i }).first().click()
  await expect(page.locator('tr').filter({ hasText: name }).first()).toBeVisible({ timeout: 30_000 })
  await audit.screenshot('product-created-in-ui')
  await audit.end()
})

test('drug store creates a product with an uploaded image from the UI', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '16-product-image-ui' })
  const stamp = Date.now().toString(36)
  const name = `Image Product ${stamp}`

  await loginViaUI(page, accounts.drugStore.email, accounts.drugStore.password)
  await page.goto('/inventory')
  await page.getByRole('button', { name: 'إضافة منتج', exact: true }).click()

  const dialog = page.locator('div.fixed').filter({ has: page.getByRole('heading', { name: 'إضافة منتج جديد' }) }).first()
  await expect(dialog).toBeVisible()
  const field = (label) => dialog.locator('label').filter({ hasText: label }).locator('xpath=..').locator('input').first()
  await field('اسم المنتج').fill(name)
  await field('الاسم العلمي').fill(`QA Image ${stamp}`)
  await field('السعر').fill('2500')
  await field('الكمية').fill('12')
  await field('تاريخ الانتهاء').fill('2027-12-31')
  await field('الباركود').fill(`IMG${stamp}`)
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'qa-product.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip9sAAAAASUVORK5CYII=', 'base64'),
  })

  const [response] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith('/api/products') && res.request().method() === 'POST'),
    page.getByRole('button', { name: 'حفظ المنتج', exact: true }).click(),
  ])
  expect(response.status()).toBe(201)
  const responseText = await response.text()
  const jsonStart = responseText.indexOf('{')
  expect(jsonStart, `Product upload returned no JSON: ${responseText.slice(0, 300)}`).toBeGreaterThanOrEqual(0)
  const body = JSON.parse(responseText.slice(jsonStart))
  const product = body.product ?? body
  expect(product.image_path).toMatch(/^product-images\//)
  const imageResponse = await page.request.get(`${api.replace(/\/api$/, '')}${product.image_url}`)
  expect(imageResponse.status()).toBe(200)
  expect(imageResponse.headers()['content-type']).toContain('image/png')
  audit.productImageSaved = true
  await audit.screenshot('product-image-uploaded')
  await audit.end()
})
