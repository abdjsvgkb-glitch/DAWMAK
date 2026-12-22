import { test, expect } from '@playwright/test'
import { loadAccounts, apiRequest } from '../helpers/accounts.js'
import { loginViaUI } from '../helpers/auth.js'

const { accounts, backendApi } = loadAccounts()

test('assigned captain accepts, receives, shares location, and completes a marketplace delivery', async ({ page, browser, request }) => {
  const stamp = Date.now().toString(36)
  const api = backendApi

  const plan = await apiRequest(request, 'POST', `${api}/admin/plans`, {
    token: accounts.admin.token,
    body: {
      name: `QA Delivery ${stamp}`,
      price: 1,
      duration_days: 30,
      max_products: 100,
      features: { products: true, reports: true, deliveries: true },
      is_active: true,
    },
  })
  expect(plan.status).toBe(201)

  const assignedPlan = await apiRequest(request, 'POST', `${api}/admin/manage/users/${accounts.drugStore.id}/change-plan`, {
    token: accounts.admin.token,
    body: { plan_id: plan.data.plan.id },
  })
  expect(assignedPlan.status).toBe(200)

  const captainEmail = `captain.${stamp}@dawmak-audit.test`
  const captain = await apiRequest(request, 'POST', `${api}/admin/users`, {
    token: accounts.drugStore.token,
    body: {
      name: `QA Captain ${stamp}`,
      email: captainEmail,
      password: accounts.drugStore.password,
      role: 'captain',
    },
  })
  expect(captain.status).toBe(201)

  const order = await apiRequest(request, 'POST', `${api}/orders`, {
    token: accounts.pharmacyA.token,
    body: {
      items: [{
        product_id: accounts.productDS.id,
        listing_id: accounts.productDS.marketplaceListingId,
        quantity: 1,
      }],
      drug_store_id: accounts.drugStore.id,
      supplier_id: accounts.drugStore.id,
      payment_method: 'cash',
      customer_name: `QA Pharmacy ${stamp}`,
      customer_phone: '07700004444',
      customer_location: 'Baghdad QA delivery address',
    },
  })
  expect(order.status).toBe(201)
  const orderId = order.data.id ?? order.data.order?.id
  expect(orderId).toBeTruthy()

  const delivery = await apiRequest(request, 'POST', `${api}/deliveries`, {
    token: accounts.drugStore.token,
    body: { order_id: orderId, driver_id: captain.data.id },
  })
  expect([200, 201]).toContain(delivery.status)
  const deliveryId = delivery.data.id

  const trackingFor = async () => {
    const result = await apiRequest(request, 'GET', `${api}/orders/${orderId}/delivery-tracking`, {
      token: accounts.pharmacyA.token,
    })
    expect(result.status).toBe(200)
    return result.data
  }
  expect(await trackingFor()).toMatchObject({ tracking: false, status: 'assigned' })

  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation({ latitude: 33.3152, longitude: 44.3661, accuracy: 15 })
  await loginViaUI(page, captainEmail, accounts.drugStore.password)
  await page.goto('/captain')
  await expect(page.getByRole('heading', { name: 'Captain Portal' })).toBeVisible()

  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: /موافقة/ }).click()
  await expect(page.getByRole('button', { name: /استلمت الطلب/ })).toBeVisible()
  expect(await trackingFor()).toMatchObject({ tracking: false, status: 'accepted' })

  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: /استلمت الطلب/ }).click()
  await expect(page.getByRole('button', { name: /تم التسليم/ })).toBeVisible()

  await expect.poll(trackingFor, { timeout: 30_000, intervals: [500, 1000, 2000] }).toMatchObject({
    tracking: true,
    status: 'received',
    location_lat: 33.3152,
    location_lng: 44.3661,
  })

  const buyerContext = await browser.newContext({ locale: 'ar-IQ', timezoneId: 'Asia/Baghdad' })
  const buyerPage = await buyerContext.newPage()
  await loginViaUI(buyerPage, accounts.pharmacyA.email, accounts.pharmacyA.password)
  await buyerPage.goto('/marketplace')
  await buyerPage.getByRole('button', { name: /طلباتي/ }).click()
  await expect(buyerPage.getByText(accounts.productDS.name, { exact: true }).first()).toBeVisible()
  await expect(buyerPage.getByText('قيد التوصيل — تابع المندوب على الخريطة', { exact: true })).toBeVisible()
  await expect(buyerPage.getByRole('link', { name: /عرض موقع التوصيل على الخريطة/ })).toBeVisible()
  await buyerContext.close()

  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: /تم التسليم/ }).click()
  await expect.poll(trackingFor, { timeout: 10_000 }).toMatchObject({ tracking: false, status: 'delivered' })
})
