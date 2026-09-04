// UI login helper - exercises the real login form like an actual user would.
export async function loginViaUI(page, email, password) {
  await page.goto('/')
  await page.getByPlaceholder('example@email.com').waitFor({ state: 'visible', timeout: 20_000 })
  await page.getByPlaceholder('example@email.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click()
  // After login, the app renders the role home (never the login form)
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
  await page.getByPlaceholder('example@email.com').waitFor({ state: 'detached', timeout: 20_000 }).catch(() => {})
}