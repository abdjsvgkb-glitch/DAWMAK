import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

// Flow 1 — Authentication: unauthenticated access, UI registration, admin login.
const { accounts } = loadAccounts()

test.describe('Flow 1 — Authentication (login / register)', () => {
  test('unauthenticated user is shown the login screen for protected routes', async ({ page }, testInfo) => {
    const audit = startAudit(page, { testInfo, flow: '1.1-protected-login' })
    try {
      await page.goto('/pharmacy/pos')
      await expect(page.getByPlaceholder('example@email.com')).toBeVisible()
      await expect(page.getByRole('button', { name: 'تسجيل الدخول', exact: true })).toBeVisible()
      await audit.screenshot('protected-route-login')
    } finally { await audit.end() }
  })

  test('a brand new pharmacy can register through the UI', async ({ page }, testInfo) => {
    const audit = startAudit(page, { testInfo, flow: '1.2-register' })
    const email = `ui.register.pharmacy.${Date.now()}@dawmak-audit.test`
    try {
      await page.goto('/')
      await expect(page.getByRole('button', { name: /إنشاء حساب/ })).toBeVisible()
      await page.getByText('ليس لديك حساب؟').click()

      await page.getByPlaceholder('أدخل الاسم الكامل').fill('Audit UI Registrant')
      await page.getByPlaceholder('example@email.com').fill(email)
      await page.getByPlaceholder('07701234567').fill(`077${String(Date.now()).slice(-8)}`)
      await page.getByPlaceholder('••••••••').fill('Audit-pass-123!')
      await page.getByPlaceholder('أعد كتابة كلمة المرور').fill('Audit-pass-123!')
      await page.getByRole('button', { name: /صيدلية/ }).first().click()
      await page.getByRole('button', { name: 'إنشاء حساب', exact: true }).click()

      await page.waitForURL((u) => u.pathname === '/dashboard', { timeout: 25_000 })
      // pharmacy home: quick actions landing
      await expect(page.getByText('بيع جديد', { exact: true })).toBeVisible({ timeout: 20_000 })
      await audit.screenshot('registered-pharmacy')
    } finally { await audit.end() }
  })

  test('seeded admin signs in through the UI', async ({ page }, testInfo) => {
    const audit = startAudit(page, { testInfo, flow: '1.3-admin-login' })
    try {
      await loginViaUI(page, accounts.admin.email, accounts.admin.password)
      // The consolidated admin portal uses /admin as its dashboard route.
      await page.waitForURL((u) => u.pathname === '/admin')
      await expect(page.getByRole('heading', { name: 'نظرة عامة' })).toBeVisible()
      audit.gotAdmin = true
      await audit.screenshot('admin-login')
    } finally { await audit.end() }
  })
})
