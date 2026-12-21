import api from './axios.js'

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || [] } catch { return [] } }
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v))

export const saveCatalog = (uid, items) => { try { write(`pos_catalog_${uid}`, items) } catch { /* storage full */ } }
export const loadCatalog = (uid, q = '') => read(`pos_catalog_${uid}`).filter((i) =>
  !q || JSON.stringify([i.product?.name, i.product?.scientific_name, i.product?.barcode]).toLowerCase().includes(q.toLowerCase()))
export const queueSale = (uid, sale) => write(`pos_queue_${uid}`, [...read(`pos_queue_${uid}`), sale])
export const queued = (uid) => read(`pos_queue_${uid}`)

let busy = false
export async function syncSales(uid) {
  if (busy) return
  busy = true
  try {
    for (const sale of queued(uid)) {
      try {
        await api.post('/pharmacy/pos/checkout', sale)
      } catch (e) {
        const s = e.response?.status
        // network/server/session problem: keep it and retry later
        if (!s || s >= 500 || [401, 403, 429].includes(s)) break
        write(`pos_failed_${uid}`, [...read(`pos_failed_${uid}`), { ...sale, error: e.response.data?.message }])
      }
      write(`pos_queue_${uid}`, queued(uid).filter((x) => x.client_ref !== sale.client_ref))
    }
  } finally { busy = false }
}
export const failed = (uid) => read(`pos_failed_${uid}`)
