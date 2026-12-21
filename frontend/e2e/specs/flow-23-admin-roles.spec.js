import { test, expect } from '@playwright/test'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

async function loginAsAdmin(page) {
  await page.goto('/')
  await page.addStyleTag({ content: '*,*::before,*::after{animation-duration:0.01ms!important;animation-delay:0ms!important;transition-duration:0.01ms!important;scroll-behavior:auto!important}' })
  await page.getByPlaceholder('example@email.com').fill(accounts.admin.email)
  await page.getByPlaceholder('••••••••').fill(accounts.admin.password)
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click({ force: true })
  await page.waitForURL((url) => url.pathname === '/admin', { timeout: 20_000 })
}

test('legacy admin enters the consolidated admin portal', async ({ page }) => {
  await loginAsAdmin(page)
  await expect(page.getByRole('heading', { name: 'نظرة عامة' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'المستخدمون' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'إدارة المشرفين' })).toHaveCount(0)
})

test('admin can open the support inbox at phone width without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loginAsAdmin(page)
  await page.getByRole('button', { name: 'القائمة' }).click()
  await expect(page.getByRole('link', { name: 'رسائل الدعم' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('link', { name: 'رسائل الدعم' }).click()
  await expect(page.getByRole('heading', { name: 'رسائل الدعم' })).toBeVisible()
  const width = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }))
  expect(width.content).toBeLessThanOrEqual(width.viewport + 1)
})
