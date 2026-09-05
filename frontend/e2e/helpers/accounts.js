import { readFileSync } from 'node:fs'
import path from 'node:path'

const FILE = path.join('e2e-reports', 'accounts.json')

export function loadAccounts() {
  return JSON.parse(readFileSync(FILE, 'utf8'))
}

export async function apiRequest(context, method, pathName, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const client = context?.request ?? context
  const res = await client[method.toLowerCase()](`${pathName}`, {
    headers,
    data: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try { data = await res.json() } catch {}
  return { status: res.status(), ok: res.ok(), data }
}