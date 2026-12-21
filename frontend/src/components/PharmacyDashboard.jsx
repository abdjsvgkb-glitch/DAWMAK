import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import axios from '../axios.js'
import PharmacyAlerts from './PharmacyAlerts'

const iqd = (n) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} د.ع`

export default function PharmacyDashboard({ user }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState(null)

  const load = async () => {
    setLoading(true)
    setFailure(null)
    try {
      const res = await axios.get('/pharmacy/dashboard-summary')
      setSummary(res.data)
    } catch (err) {
      // the status code tells whether the server is down (none), the session ended (401), or a bug (500)
      setFailure(err.response ? `رمز الخطأ ${err.response.status}` : 'لا يوجد اتصال بالخادم')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'صباح الخير' : 'مساء الخير'
  const today = new Date().toLocaleDateString('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long' })

  const rows = summary ? [
    { label: 'منتجات ناقصة', value: summary.low_stock_count + summary.out_of_stock_count, note: `${summary.out_of_stock_count} نفدت تماماً`, to: '/pharmacy/inventory', warn: true },
    { label: 'ديون على العملاء', value: iqd(summary.debts_due), to: '/debt', warn: summary.debts_due > 0 },
    { label: 'طلبات من المذاخر', value: summary.open_orders, note: `${summary.orders_in_delivery} بالتوصيل`, to: '/orders' },
    { label: 'عروض جديدة بالسوق', value: summary.new_offers_count, to: '/marketplace' },
  ] : []

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <header>
        <p className="text-xs text-gray-500 dark:text-gray-400">{today}</p>
        <h1 className="text-xl font-bold text-brand-900 dark:text-white">{greeting}، {user?.store_name || user?.name || ''}</h1>
      </header>

      <section className="rounded-2xl bg-brand-900 text-white p-5">
        <p className="text-sm text-brand-200">مبيعات اليوم</p>
        <p className="text-3xl font-bold mt-1 tabular-nums">{loading ? '—' : iqd(summary?.sales_today_total)}</p>
        <p className="text-sm text-brand-200 mt-1">{summary ? `${summary.sales_today_count} فاتورة` : ' '}</p>
        <Link to="/pharmacy/pos" className="mt-4 flex items-center justify-center rounded-xl bg-white text-brand-900 font-bold py-3.5 active:scale-[0.99]">
          بيع جديد
        </Link>
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[['طلب من مذخر', '/marketplace'], ['إضافة مخزون', '/pharmacy/inventory'], ['الطلبات', '/orders'], ['المساعد الذكي', '/ai-assistant']].map(([label, to]) => (
          <Link key={to} to={to} className={`rounded-xl border py-3 px-2 text-center text-sm font-medium ${to === '/ai-assistant' ? 'border-accent-200 dark:border-accent-700 bg-accent-50 dark:bg-accent-900/30 text-accent-700 dark:text-accent-300 font-bold' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-brand-800 dark:text-gray-100'}`}>
            {label}
          </Link>
        ))}
      </div>

      {loading && <div className="h-40 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse" />}

      {failure && (
        <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 text-center">
          <p className="font-medium text-gray-800 dark:text-gray-100">تعذر تحميل ملخص اليوم</p>
          <p className="text-sm text-gray-500 mt-1">{failure}</p>
          <button onClick={load} className="mt-3 px-5 py-2 rounded-lg bg-accent-600 text-white text-sm font-medium">إعادة المحاولة</button>
        </div>
      )}

      {summary && (
        <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 divide-y divide-gray-100 dark:divide-gray-700">
          {rows.map((r) => (
            <Link key={r.label} to={r.to} className="flex items-center justify-between px-4 py-3.5">
              <span className="text-gray-700 dark:text-gray-200">{r.label}
                {r.note && <span className="block text-xs text-gray-500">{r.note}</span>}
              </span>
              <span className={`font-bold tabular-nums ${r.warn && r.value ? 'text-red-600' : 'text-brand-900 dark:text-white'}`}>{r.value}</span>
            </Link>
          ))}
        </section>
      )}

      <PharmacyAlerts />
    </div>
  )
}
