import http from 'k6/http'
import { check, sleep } from 'k6'
import { Counter, Gauge } from 'k6/metrics'

const BASE = __ENV.K6_BASE || 'http://127.0.0.1:8000'
const TOKENS_FILE = __ENV.K6_TOKENS || 'load-tokens.json'

const DURATION_S = 15 * 60
const START = Date.now()
let firstLockSeen = false

const dbLocked = new Counter('db_locked')
const hy000 = new Counter('hy000')
const hy000_5 = new Counter('hy000_5')
const resp2xx = new Counter('resp_2xx')
const resp4xx = new Counter('resp_4xx')
const resp5xx = new Counter('resp_5xx')
const reqErr = new Counter('req_errors')
const firstLockSec = new Gauge('first_lock_seconds')

const tokenData = JSON.parse(open(TOKENS_FILE))
const pharmacies = Object.entries(tokenData.pharmacies).map(([id, token]) => ({ id: Number(id), token }))
const drugStores = Object.entries(tokenData.drugStores).map(([id, token]) => ({ id: Number(id), token }))

const SUP_BY_DS = {}
for (let i = 0; i < 10; i++) {
  SUP_BY_DS[12001 + i] = 13001 + i
}

function classify(res) {
  if (res.status === 0) {
    reqErr.add(1)
    return
  }
  if (res.status >= 200 && res.status < 300) resp2xx.add(1)
  else if (res.status >= 400 && res.status < 500) resp4xx.add(1)
  else if (res.status >= 500 && res.status < 600) resp5xx.add(1)

  const body = res.body ? res.body.toLowerCase() : ''
  if (body.indexOf('database is locked') !== -1) {
    dbLocked.add(1)
    if (!firstLockSeen) {
      firstLockSeen = true
      const sec = (Date.now() - START) / 1000
      firstLockSec.add(sec)
      console.log(`[lock] FIRST_LOCK at t=${sec.toFixed(1)}s (${new Date().toISOString()})`)
    }
  }
  if (body.indexOf('sqlstate[hy000]') !== -1) hy000.add(1)
  if (/general error:\s*5/.test(body)) hy000_5.add(1)
}

function authHeader(token) {
  return { Authorization: `Bearer ${token}` }
}

function jsonHeader(token) {
  return Object.assign({ 'Content-Type': 'application/json' }, authHeader(token))
}

const csvRows = []
for (let i = 0; i < 500; i++) {
  csvRows.push(`IMP-LOAD r1 ${String(i).padStart(4, '0')},${1000 + (i % 40) * 100},10,889${String(900000 + i).padStart(6, '0')},2027-12-31`)
}
const CSV_DATA = 'الاسم,السعر,الكمية,الباركود,تاريخ_الانتهاء\n' + csvRows.join('\n') + '\n'
const MAPPING = JSON.stringify({
  name: 'الاسم',
  price: 'السعر',
  quantity: 'الكمية',
  barcode: 'الباركود',
  expiry_date: 'تاريخ_الانتهاء',
})

const SMOKE = __ENV.K6_SMOKE === '1'

export const options = (() => {
  if (SMOKE) {
    return {
      scenarios: {
        pos: { executor: 'shared-iterations', exec: 'posFlow', vus: 1, iterations: 2, maxDuration: '1m' },
        wholesale: { executor: 'shared-iterations', exec: 'wholesaleFlow', vus: 1, iterations: 2, maxDuration: '1m' },
        imports: { executor: 'shared-iterations', exec: 'importFlow', vus: 1, iterations: 1, maxDuration: '1m' },
      },
      summaryTrendStats: ['avg', 'min', 'med', 'p(50)', 'p(90)', 'p(95)', 'p(99)', 'max'],
      discardResponseBodies: false,
    }
  }
  return {
    scenarios: {
      pos: {
        executor: 'ramping-vus',
        exec: 'posFlow',
        startVUs: 10,
        stages: [
          { duration: '2m', target: 10 },
          { duration: '2m', target: 25 },
          { duration: '6m', target: 50 },
          { duration: '5m', target: 50 },
        ],
        gracefulStop: '30s',
      },
      wholesale: {
        executor: 'constant-vus',
        exec: 'wholesaleFlow',
        vus: 5,
        duration: '15m',
        gracefulStop: '30s',
      },
      imports: {
        executor: 'shared-iterations',
        exec: 'importFlow',
        vus: 1,
        iterations: 3,
        maxDuration: '16m',
        startTime: '10s',
      },
    },
    summaryTrendStats: ['avg', 'min', 'med', 'p(50)', 'p(90)', 'p(95)', 'p(99)', 'max'],
    discardResponseBodies: false,
  }
})()

const posCache = {}

export function setup() {
  return { startWall: Date.now() }
}

function posFixtures(data, vu, force) {
  if (!posCache[vu] || force) {
    const u = pharmacies[(vu - 1) % pharmacies.length]
    const res = http.get(
      `${BASE}/api/pharmacy/pos/inventory?limit=6`,
      { headers: authHeader(u.token), tags: { name: 'pos inventory(initial)' }, timeout: '30s' }
    )
    classify(res)
    const entries = []
    if (res.status === 200) {
      for (const it of res.json()) {
        if (it.batches && it.batches.length > 0) {
          entries.push({ invId: it.batches[0].id, barcode: it.product && it.product.barcode, name: it.product && it.product.name })
        }
      }
    }
    posCache[vu] = { user: u, entries }
    if (!entries.length) console.error(`[pos] VU ${vu} inventory empty (status=${res.status}); retrying next iteration`)
  }
  return posCache[vu]
}

export function posFlow(data) {
  const vu = __VU
  let { user, entries } = posFixtures(data, vu)
  const iter = __ITER
  const iStart = Date.now()
  const u = user

  if (!entries.length) {
    posFixtures(data, vu, true)
    ;({ user, entries } = posCache[vu])
  }

  if (!entries.length) {
    console.error(`[pos] VU ${vu} still no inventory entries; skipping iteration (t=${((Date.now() - START) / 1000).toFixed(0)}s)`)
    sleep(20)
    return
  }

  const e = entries[iter % entries.length]
  const name = e.name || 'دواء'

  const searchRes = http.get(
    `${BASE}/api/pharmacy/pos/search`,
    { params: { q: name }, headers: authHeader(u.token), tags: { name: 'pos search' }, timeout: '30s' }
  )
  classify(searchRes)
  check(searchRes, { 'search 200': (r) => r.status === 200 })

  let barcode = e.barcode
  if (!barcode && searchRes.status === 200) {
    const items = searchRes.json()
    if (Array.isArray(items) && items.length > 0) barcode = items[0].product && items[0].product.barcode
  }

  if (barcode) {
    const bcRes = http.get(
      `${BASE}/api/pharmacy/pos/barcode/${encodeURIComponent(barcode)}`,
      { headers: authHeader(u.token), tags: { name: 'pos barcode' }, timeout: '30s' }
    )
    classify(bcRes)
    check(bcRes, { 'barcode 200/404': (r) => r.status === 200 || r.status === 404 })
  }

  const checkoutRes = http.post(
    `${BASE}/api/pharmacy/pos/checkout`,
    JSON.stringify({
      items: [{ pharmacy_inventory_id: e.invId, quantity: 1 }],
      payment_method: 'cash',
    }),
    { headers: jsonHeader(u.token), tags: { name: 'pos checkout' }, timeout: '30s' }
  )
  classify(checkoutRes)
  check(checkoutRes, { 'checkout 201': (r) => r.status === 201 })

  const elapsed = (Date.now() - iStart) / 1000
  if (elapsed < 20) sleep(20 - elapsed)
}

export function wholesaleFlow(data) {
  const u = drugStores[(__ITER + __VU) % drugStores.length]
  const iStart = Date.now()

  const listRes = http.get(
    `${BASE}/api/supplier/orders`,
    { headers: authHeader(u.token), tags: { name: 'wholesale list' }, timeout: '30s' }
  )
  classify(listRes)
  check(listRes, { 'list 200': (r) => r.status === 200 })

  if (listRes.status === 200) {
    const orders = listRes.json()
    const pending = Array.isArray(orders) ? orders.find((o) => o.status === 'pending' && o.id) : null
    if (pending) {
      const supId = SUP_BY_DS[u.id] || 13001
      const apprRes = http.patch(
        `${BASE}/api/supplier/orders/${pending.id}/approve`,
        JSON.stringify({ supplier_id: supId }),
        { headers: jsonHeader(u.token), tags: { name: 'wholesale approve' }, timeout: '30s' }
      )
      classify(apprRes)
      check(apprRes, { 'approve 200': (r) => r.status === 200 })
    }
  }

  const elapsed = (Date.now() - iStart) / 1000
  if (elapsed < 5) sleep(5 - elapsed)
}

const IMPORT_AT = [180, 420, 660]

export function importFlow(data) {
  const target = START + IMPORT_AT[__ITER] * 1000
  const wait = SMOKE ? 0 : target - Date.now()
  if (wait > 0) sleep(wait / 1000)

  const u = pharmacies[0]
  const body = {
    file: http.file(CSV_DATA, 'import-500.csv', 'text/csv'),
    mapping: MAPPING,
  }
  const tStart = Date.now()
  const res = http.post(
    `${BASE}/api/import/execute`,
    body,
    { headers: authHeader(u.token), tags: { name: 'import execute' }, timeout: '300s' }
  )
  classify(res)
  const elapsed = ((Date.now() - tStart) / 1000).toFixed(1)
  if (res.status === 200) {
    try {
      const j = res.json()
      const errs = (j.errors || []).slice(0, 5)
      console.log(`[import] iter=${__ITER} t=${((Date.now() - START) / 1000).toFixed(1)}s dur=${elapsed}s ok=${j.success_count} failed=${j.failed_count} errs=${JSON.stringify(errs)}`)
    } catch (e) {
      console.log(`[import] iter=${__ITER} t=${((Date.now() - START) / 1000).toFixed(1)}s dur=${elapsed}s status=${res.status} parse-err`)
    }
  } else {
    console.log(`[import] iter=${__ITER} t=${((Date.now() - START) / 1000).toFixed(1)}s dur=${elapsed}s status=${res.status} err=${(res.body || '').slice(0, 160)}`)
  }
}