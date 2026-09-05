import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

// Scenario (i): the SPA renders in Arabic, right-to-left, after login.
test('app renders Arabic RTL after pharmacy login', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '17-rtl' })
  await loginViaUI(page, accounts.pharmacyA.email, accounts.pharmacyA.password)

  const dir = await page.evaluate(() => document.documentElement.dir)
  const lang = await page.evaluate(() => document.documentElement.lang)
  const bodyDir = await page.evaluate(() => getComputedStyle(document.body).direction)

  const hasArabic = (await page.locator('body').innerText()).match(/[\u0600-\u06FF]{2,}/)
  expect(hasArabic).toBeTruthy()

  // The RTL contract is either the document flag or the effective style.
  const rtlOk = dir === 'rtl' || bodyDir === 'rtl'
  expect(rtlOk).toBe(true)
  await audit.screenshot('rtl-home')
  await audit.end()
})