import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const PER_TEST_DIR = path.join('e2e-reports', 'per-test')

export function startAudit(page, { testInfo, flow }) {
  const audit = {
    flow,
    startedAt: new Date().toISOString(),
    console: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
    dialogs: [],
    popups: 0,
    screenshots: [],
    timings: {},
  }

  const on = page && typeof page.on === 'function' ? page.on.bind(page) : () => {}

  on('console', (msg) => {
    const type = msg.type()
    if (type === 'error' || type === 'warning') {
      audit.console.push({ type, text: msg.text() })
    }
  })
  on('pageerror', (err) => audit.pageErrors.push({ message: String(err?.message || err) }))
  on('requestfailed', (req) => {
    audit.requestFailures.push({
      method: req.method(),
      url: req.url(),
      error: req.failure()?.errorText || 'failed',
    })
  })
  on('response', (res) => {
    if (res.status() >= 400) {
      audit.httpErrors.push({ status: res.status(), method: res.request().method(), url: res.url() })
    }
  })
  on('dialog', (d) => { audit.dialogs.push(d.message()); d.accept().catch(() => {}) })
  on('popup', (p) => { audit.popups += 1; p.close().catch(() => {}) })

  audit.screenshot = async (name) => {
    mkdirSync(PER_TEST_DIR, { recursive: true })
    const file = path.join(PER_TEST_DIR, `${safe(testInfo.testId)}__${name}.png`)
    await page.screenshot({ path: file, fullPage: true }).catch(() => {})
    audit.screenshots.push(file)
    return file
  }

  audit.end = async () => {
    audit.durationMs = Date.now() - new Date(audit.startedAt).getTime()
    try {
      audit.timings = await page.evaluate(() => {
        const nt = performance.getEntriesByType('navigation')[0]
        return {
          url: window.location.href,
          domContentLoaded: nt ? Math.round(nt.domContentLoadedEventEnd - nt.startTime) : null,
          load: nt ? Math.round(nt.loadEventEnd - nt.startTime) : null,
          bytes: nt ? nt.transferSize : null,
        }
      })
    } catch { /* page may be gone */ }
    mkdirSync(PER_TEST_DIR, { recursive: true })
    const file = path.join(PER_TEST_DIR, `${safe(testInfo.testId)}.json`)
    const payload = JSON.stringify({ flow, title: testInfo.title, project: testInfo.project.name, ...audit }, null, 2)
    writeFileSync(file, payload)
    try {
      await testInfo.attach('audit.json', { body: payload, contentType: 'application/json' })
    } catch {}
    return audit
  }

  return audit
}

function safe(s) {
  return String(s).replace(/[^\w\-]+/g, '_').slice(0, 120)
}