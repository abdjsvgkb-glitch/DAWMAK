import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// DB-agnostic thin query layer for the audit specs.
//   PW_DB_SOURCE = 'sqlite' (default) -> backend/database/database.sqlite via node:sqlite
//   PW_DB_SOURCE = 'pg'       -> local PostgreSQL via psql (same layout as backend/.env)
//   PW_PSQL      -> path to psql.exe when psql is not on PATH
const SOURCE = process.env.PW_DB_SOURCE || 'sqlite'
const BACKEND = path.resolve(process.cwd(), '..', 'backend')
const PSQL = process.env.PW_PSQL || 'psql'
const PG_HOST = process.env.PW_PG_HOST || '127.0.0.1'
const PG_PORT = process.env.PW_PG_PORT || '55432'
const PG_USER = process.env.PW_PG_USER || 'postgres'
const PG_NAME = process.env.PW_PG_NAME || 'dawmak'

// Keep direct test DB reads/writes on the same explicitly selected isolated
// database as the test backend when PW_SQLITE_FILE is provided.
const sqliteFile = process.env.PW_SQLITE_FILE || path.join(BACKEND, 'database', 'database.sqlite')

function coerce(v) {
  return typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v
}

function pgLiteral(v) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number') return String(v)
  return `'${String(v).replace(/'/g, "''")}'`
}

function pgBuild(sql, params) {
  let i = 0
  return sql
    .replace(/\?(\d+)?/g, (m, n) => pgLiteral(n ? params[Number(n) - 1] : params[i++]))
    .replace(/\bdatetime\('now'\)/g, "now()")
    .replace(/`/g, '"')
}

function pgExecFlags(sql) {
  return ['-X', '-q', '-t', '-A', '-h', PG_HOST, '-p', PG_PORT, '-U', PG_USER, '-d', PG_NAME, '-c', sql]
}

function pgColumns(sql) {
  const starMatch = sql.match(/SELECT\s+\*\s+FROM\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/i)
  if (starMatch) {
    const meta = execFileSync(
      PSQL,
      [...pgExecFlags(`SELECT column_name FROM information_schema.columns WHERE table_name = '${starMatch[1]}' ORDER BY ordinal_position`)],
      { encoding: 'utf8' }
    )
    return meta.split(/\r?\n/).filter((l) => l.trim() !== '')
  }
  const selMatch = sql.match(/SELECT\s+(.+?)\s+FROM/i)
  if (!selMatch) return null
  return selMatch[1].split(',').map((p) => {
    const expr = p.trim()
    const asMatch = expr.match(/\s+as\s+("?[A-Za-z_][A-Za-z0-9_]*"?)$/i)
    if (asMatch) return asMatch[1].replace(/^"|"$/g, '')
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(expr)) return expr
    if (/^\s*["`]([A-Za-z_][A-Za-z0-9_]*)["`]\s*$/.test(expr)) return expr.replace(/["`]/g, '')
    const aliasMatch = expr.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/)
    return aliasMatch ? aliasMatch[1] : 'value'
  })
}

function pgFetch(sql, params) {
  const built = pgBuild(sql, params)
  const cols = pgColumns(sql)
  const out = execFileSync(PSQL, pgExecFlags(built), { encoding: 'utf8' })
  return out
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((line) => {
      const cells = line.split('|')
      const row = {}
      if (cols && cols.length === cells.length) {
        cols.forEach((c, i) => (row[c] = coerce(cells[i])))
      } else {
        row.value = coerce(cells[0])
      }
      return row
    })
}

export function q(sql, ...params) {
  return SOURCE === 'pg' ? pgFetch(sql, params) : sqliteAll(sql, params, true)
}

export function oneQ(sql, ...params) {
  return q(sql, ...params)[0]
}

export function run(sql, ...params) {
  if (SOURCE === 'pg') {
    const built = pgBuild(sql, params)
    const out = execFileSync(PSQL, pgExecFlags(`${built} RETURNING id`), { encoding: 'utf8' })
    return Number(out.trim())
  }
  const d = new DatabaseSync(sqliteFile)
  try {
    const info = d.prepare(sql).run(...params)
    return Number(info.lastInsertRowid)
  } finally {
    d.close()
  }
}

function sqliteAll(sql, params, readOnly) {
  const d = new DatabaseSync(sqliteFile, readOnly ? { readOnly: true } : {})
  try {
    const st = d.prepare(sql)
    return (params.length ? st.all(...params) : st.all()).map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, coerce(v)]))
    )
  } finally {
    d.close()
  }
}
