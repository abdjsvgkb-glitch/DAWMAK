import { test, expect } from '@playwright/test'
import { startAudit } from '../helpers/monitor.js'
import { loginViaUI } from '../helpers/auth.js'
import { loadAccounts } from '../helpers/accounts.js'

const { accounts } = loadAccounts()

// Flow 8 — Bonus engine: create a buy-2-get-1 offer on an owned product.
test('drug store creates a bonus offer through the UI', async ({ page }, testInfo) => {
  const audit = startAudit(page, { testInfo, flow: '8-bonus-engine' })
  try {
    await loginViaUI(page, accounts.drugStore.email, accounts.drugStore.password)
    await page.goto('/bonus')
    await expect(page.getByRole('heading', { name: 'عروض المكافآت' })).toBeVisible({ timeout: 25_000 })

    await page.getByRole('button', { name: '+ عرض جديد' }).click()
    const modal = page.getByText('عرض مكافأة جديد', { exact: true })
    await expect(modal).toBeVisible()

    // product select holds owned products incl. our seeded syrup (options load async)
    const combobox = page.getByRole('combobox').first()
    let optionValue = null
    await expect
      .poll(async () => {
        optionValue = await combobox.locator('option').evaluateAll(
          (opts, prefix) => {
            const el = opts.find((o) => (o.textContent ?? '').trim().startsWith(prefix))
            return el ? el.value : null
          },
          'Audit Syrup D'
        )
        return optionValue
      }, { timeout: 15_000 })
      .not.toBeNull()
    await combobox.selectOption(optionValue)

    await page.getByPlaceholder('مثال: عروض الصيف').fill('عرض ترويجي للتدقيق')
    await page.getByPlaceholder('10').fill('2')
    await page.getByPlaceholder('2').fill('1')
    await page.getByRole('button', { name: 'إنشاء العرض', exact: true }).click()

    await expect(page.getByText('عرض مكافأة جديد', { exact: true })).toBeHidden({ timeout: 20_000 }).catch(() => {})
    await expect(page.getByText(/اشترِ 2/).first()).toBeVisible({ timeout: 20_000 })
    audit.offerCreated = true
    await audit.screenshot('bonus-offer')
  } finally { await audit.end() }
})