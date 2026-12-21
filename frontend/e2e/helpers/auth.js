// UI login helper - exercises the real login form like an actual user would.
export async function loginViaUI(page, email, password) {
  await page.goto('/')
  await page.getByPlaceholder('example@email.com').waitFor({ state: 'visible', timeout: 20_000 })
  await page.getByPlaceholder('example@email.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click()
  // This is a SPA login; waiting for networkidle can burn 30s on polling pages.
  // Fail here with the server's actual message instead of letting later route
  // assertions time out while the user is still on the login screen.
  const emailField = page.getByPlaceholder('example@email.com')
  try {
    await emailField.waitFor({ state: 'detached', timeout: 20_000 })
  } catch {
    const message = await page.getByRole('alert').textContent().catch(() => null)
    throw new Error(`UI login did not complete${message ? `: ${message.trim()}` : '.'}`)
  }
}
