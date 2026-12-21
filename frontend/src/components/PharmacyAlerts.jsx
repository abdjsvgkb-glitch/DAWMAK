import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../axios.js'
import { fmtIQD } from '../utils/money'

export default function PharmacyAlerts() {
  const [data, setData] = useState(null)
  useEffect(() => { api.get('/pharmacy/alerts').then((r) => setData(r.data)).catch(() => {}) }, [])
  if (!data || (!data.low.length && !data.expiring.length)) return null
  return (
    <div dir="rtl" className="m-4 space-y-2">
      <details className="p-3 rounded-xl border">
        <summary className="font-bold text-amber-600">النواقص: {data.low.length}</summary>
        {data.low.map((i, n) => (
          <div key={n} className="py-2 border-b">
            {i.name} — المتبقي {i.quantity} <Link className="text-blue-600 mr-2" to="/marketplace">اطلب من المذخر</Link>
            {i.alternatives.length > 0 && (
              <p className="text-sm">بالسوق (نفس المادة، راجع التركيز والشكل): {i.alternatives.map((a) => `${a.name} ${fmtIQD(a.price)}`).join('، ')}</p>
            )}
          </div>
        ))}
      </details>
      <details className="p-3 rounded-xl border">
        <summary className="font-bold text-red-600">منتهي أو قريب الانتهاء (90 يوم): {data.expiring.length}</summary>
        {data.expiring.map((i, n) => <p key={n}>{i.name} — {i.quantity} — {i.expiry}</p>)}
      </details>
    </div>
  )
}
