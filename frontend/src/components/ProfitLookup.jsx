import { useState, useEffect } from 'react'
import api from '../axios.js'
import { fmtIQD } from '../utils/money'

export default function ProfitLookup() {
  const [usdRate, setUsdRate] = useState()
  useEffect(() => {
    api.get('/settings/usd-rate').then((r) => setUsdRate(r.data.rate)).catch(() => {})
  }, [])
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(null)
  const search = async () => {
    if (!q.trim()) return setRows(null)
    try {
      const res = await api.get('/pharmacy/pos/search', { params: { q: q.trim() } })
      setRows(res.data)
    } catch { setRows([]) }
  }
  return (
    <div dir="rtl" className="card p-3 sm:p-4">
      <div className="flex gap-2 items-center">
        <input className="input flex-1 min-w-0" placeholder="اسم العلاج لعرض الشراء والبيع والربح"
          value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
        <button className="btn-primary btn-md shrink-0" onClick={search}>بحث</button>
      </div>
      {rows?.length === 0 && <p className="mt-2">لا توجد نتائج.</p>}
      {rows?.map((r) => {
        const buy = Number(r.cost_price) || 0
        const sell = Number(r.retail_price) || 0
        const known = buy > 0 && sell > 0
        return (
          <div key={r.id} className="mt-3 p-3 rounded-lg border">
            <b>{r.product?.name}</b>
            <p>الشراء: {buy ? fmtIQD(buy, usdRate) : 'غير مدخل'} | البيع: {sell ? fmtIQD(sell, usdRate) : 'غير مدخل'} | المتوفر: {r.stock_quantity}</p>
            {known && (
              <p className={sell < buy ? 'text-red-600 font-bold' : 'text-green-600 font-bold'}>
                {sell < buy ? 'خسارة' : 'الربح'}: {fmtIQD(Math.abs(sell - buy), usdRate)} ({Math.round(Math.abs(sell - buy) / buy * 100)}%)
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
