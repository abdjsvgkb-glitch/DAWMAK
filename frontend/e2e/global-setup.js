import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

const API = process.env.PW_API_URL || 'http://127.0.0.1:8000'

function requireEnv(name) {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name} - credentials must come from the environment, never a file.`)
  return v
}

// Intentional: no hard-coded defaults. Passwords come from the environment only.
const ADMIN = {
  email: requireEnv('PW_ADMIN_EMAIL'),
  password: requireEnv('PW_ADMIN_PASSWORD'),
}

// One random strong password shared by every self-registered QA account (secure, non-repeating).
const PASSWORD = randomBytes(16).toString('base64url') + 'A1!'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function apiCall(method, pathName, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API}/api${pathName}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try { data = await res.json() } catch {}
  return { status: res.status, ok: res.ok, data }
}

async function createAccount(stamp, key, name, role) {
  const email = `audit.${key}.${stamp}@dawmak-audit.test`
  const r = await apiCall('POST', '/register', {
    body: { name, email, password: PASSWORD, password_confirmation: PASSWORD, role },
  })
  if (!r.ok) throw new Error(`register ${key} failed: ${r.status} ${JSON.stringify(r.data)}`)
  return {
    key, name, email, password: PASSWORD, role,
    id: r.data.user.id,
    token: r.data.token,
  }
}

async function createSupplierAccount(parent, stamp) {
  const email = `audit.supplier.${stamp}@dawmak-audit.test`
  const r = await apiCall('POST', '/admin/users', {
    token: parent.token,
    body: { name: 'Audit Supplier', email, password: PASSWORD, role: 'supplier' },
  })
  if (!r.ok) throw new Error(`create supplier failed: ${r.status} ${JSON.stringify(r.data)}`)
  return loginAs({ key: 'supplier', name: 'Audit Supplier', email, password: PASSWORD, role: 'supplier' })
}

async function loginAs(user) {
  const r = await apiCall('POST', '/login', { body: { email: user.email, password: user.password } })
  if (!r.ok) throw new Error(`login ${user.email} failed: ${r.status} ${JSON.stringify(r.data)}`)
  return { ...user, id: r.data.user.id, token: r.data.token }
}

async function seedPharmacyInventory(token, productId, batchNumber, fields) {
  const r = await apiCall('POST', '/pharmacy/inventory/add', {
    token,
    body: {
      product_id: productId,
      quantity: fields.quantity ?? 30,
      batch_number: batchNumber,
      expiry_date: fields.expiry_date ?? '2027-12-31',
      cost_price: fields.cost_price ?? 2,
      retail_price: fields.retail_price ?? 5,
      minimum_stock_threshold: fields.threshold ?? 4,
    },
  })
  if (!r.ok) throw new Error(`addToInventory failed: ${r.status} ${JSON.stringify(r.data)}`)
  return r.data
}

export default async function globalSetup() {
  mkdirSync(path.join('e2e-reports', 'per-test'), { recursive: true })
  const stamp = Date.now()

  // 1) Accounts (self-registration is the only supported public flow for these roles)
  const pharmacyA = await createAccount(stamp, 'pa', 'Audit Pharmacy A', 'pharmacy')
  const pharmacyB = await createAccount(stamp, 'pb', 'Audit Pharmacy B', 'pharmacy')
  const drugStore = await createAccount(stamp, 'ds', `Audit Drug Store ${stamp}`, 'drug_store')
  const store = await createAccount(stamp, 'st', 'Audit Store', 'store')
  const limitPharmacy = await createAccount(stamp, 'lim', 'Audit Limit Pharmacy', 'pharmacy')

  // 2) Admin comes from the seeded DB; supplier is scoped under the test drug store.
  const admin = await loginAs(ADMIN)
  const supplier = await createSupplierAccount(drugStore, stamp)

  // 3) Seed dedicated test data inside the test accounts (read-only audit never touches production data)
  const seeded = { pharmacyAProducts: [], pharmacyBProducts: [], drugStoreProducts: [], marketplaceListings: [], warehouses: [], orders: [] }

  // Pharmacy A: owned product + pharmacy inventory (baseline for dashboards, POS, inventory)
  let r = await apiCall('POST', '/products', {
    token: pharmacyA.token,
    body: {
      name: `Audit Capsule A ${stamp}`,
      scientific_name: 'Capsula auditum A',
      price: 4.0,
      quantity: 40,
      expiry_date: '2027-12-31',
      barcode: 'AUDCAPSA',
    },
  })
  if (!r.ok) throw new Error(`pharmacy A create product: ${r.status} ${JSON.stringify(r.data)}`)
  const prodA = r.data
  seeded.pharmacyAProducts.push(prodA)
  const invA = await seedPharmacyInventory(pharmacyA.token, prodA.id, `B-A-${stamp}`, {})
  seeded.pharmacyAProducts[0].inventory = invA

  // Pharmacy B: product + inventory used ONLY for cross-tenant isolation checks
  r = await apiCall('POST', '/products', {
    token: pharmacyB.token,
    body: {
      name: `Audit Capsule B ${stamp}`,
      scientific_name: 'Capsula auditum B',
      price: 6.5,
      quantity: 25,
      expiry_date: '2027-12-31',
      barcode: 'AUDCAPSB',
    },
  })
  if (!r.ok) throw new Error(`pharmacy B create product: ${r.status} ${JSON.stringify(r.data)}`)
  const prodB = r.data
  seeded.pharmacyBProducts.push(prodB)
  const invB = await seedPharmacyInventory(pharmacyB.token, prodB.id, `B-B-${stamp}`, {})
  seeded.pharmacyBProducts[0].inventory = invB

  // Drug store: owned product (+ marketplace listing for the store, + warehouse)
  r = await apiCall('POST', '/products', {
    token: drugStore.token,
    body: {
      name: `Audit Syrup D ${stamp}`,
      scientific_name: 'Sirupus auditum D',
      price: 8.0,
      quantity: 60,
      expiry_date: '2028-06-30',
      barcode: 'AUDSYRUP',
    },
  })
  if (!r.ok) throw new Error(`drug store create product: ${r.status} ${JSON.stringify(r.data)}`)
  const prodD = r.data
  seeded.drugStoreProducts.push(prodD)

  r = await apiCall('POST', '/marketplace', {
    token: drugStore.token,
    body: {
      product_id: prodD.id,
      marketplace_price: 9.0,
      quantity_for_sale: 25,
      discount_percent: 0,
      description: `QA listing ${stamp}`,
    },
  })
  if (r.ok) seeded.marketplaceListings.push(r.data)
  // listing failure is non-fatal (may already exist from a previous run) - record only

  r = await apiCall('POST', '/warehouses', {
    token: drugStore.token,
    body: {
      name: `Audit Warehouse ${stamp}`,
      location: 'Baghdad QA',
      description: 'created by E2E global-setup',
      is_active: true,
    },
  })
  if (r.ok) seeded.warehouses.push(r.data)

  // 4) Persist the account matrix + seeded ids for the specs
  const out = {
    backendApi: `${API}/api`,
    stamp,
    accounts: { pharmacyA, pharmacyB, drugStore, store, admin, supplier, limitPharmacy },
    seeded,
  }
  out.accounts.productA = { id: prodA.id, barcode: prodA.barcode, name: prodA.name }
  out.accounts.productB = { id: prodB.id, barcode: prodB.barcode, name: prodB.name }
  out.accounts.productDS = { id: prodD.id, barcode: prodD.barcode, name: prodD.name }
  out.accounts.productDS.marketplaceListingId = seeded.marketplaceListings[0]?.id ?? null
  out.accounts.warehouseId = seeded.warehouses[0]?.id ?? null
  writeFileSync(path.join('e2e-reports', 'accounts.json'), JSON.stringify(out, null, 2))
  console.log(`[global-setup] ready. accounts: ${Object.keys(out.accounts).join(', ')}`)
  await sleep(300)
}
