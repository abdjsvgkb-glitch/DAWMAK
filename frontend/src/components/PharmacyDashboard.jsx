import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import axios from '../axios.js'
import { BRAND } from '../branding'

export default function PharmacyDashboard({ user }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetchSummary()
  }, [])

  const fetchSummary = async () => {
    setLoading(true)
    setError(false)
    try {
      const res = await axios.get('/pharmacy/dashboard-summary')
      setSummary(res.data)
    } catch (err) {
      console.error(err)
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'صباح الخير' : hour < 18 ? 'مساء الخير' : 'مساء الخير'

  const quickActions = [
    { label: 'بيع سريع', to: '/pharmacy/pos', icon: 'M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z', tone: 'success' },
    { label: 'طلب من مذخر', to: '/marketplace', icon: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z', tone: 'accent' },
    { label: 'إضافة مخزون', to: '/pharmacy/inventory', icon: 'M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z', tone: 'accent' },
    { label: 'عرض الطلبات', to: '/orders', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2', tone: 'brand' },
  ]

  const toneBg = {
    success: 'bg-success-600 hover:bg-success-700',
    accent: 'bg-accent-600 hover:bg-accent-700',
    brand: 'bg-brand-800 hover:bg-brand-900',
  }

  const cards = summary ? [
    { label: 'مبيعات اليوم', value: `$${summary.sales_today_total.toFixed(2)}`, sub: `${summary.sales_today_count} عملية بيع`, icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z', badge: 'badge-success', link: '/pharmacy/pos' },
    { label: 'طلبات مفتوحة (من المذاخر)', value: summary.open_orders, sub: 'بانتظار التجهيز أو التوصيل', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2', badge: 'badge-info', link: '/orders' },
    { label: 'قيد التوصيل', value: summary.orders_in_delivery, sub: 'طلبيات بالطريق إليك', icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z', badge: 'badge-neutral', link: '/orders' },
    { label: 'منتجات ناقصة', value: summary.low_stock_count + summary.out_of_stock_count, sub: `${summary.out_of_stock_count} نافذة تماماً`, icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z', badge: 'badge-warning', link: '/pharmacy/inventory' },
    { label: 'ديون مستحقة على العملاء', value: `$${summary.debts_due.toFixed(2)}`, sub: 'إجمالي الديون المفتوحة', icon: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 3a4 4 0 10-8 0 4 4 0 008 0z', badge: 'badge-warning', link: '/debt' },
    { label: 'عروض جديدة هذا الأسبوع', value: summary.new_offers_count, sub: 'بالسوق من المذاخر', icon: 'M17.707 9.293a1 1 0 010 1.414l-7 7a1 1 0 01-1.414 0l-7-7A.997.997 0 012 10V5a3 3 0 013-3h5c.256 0 .512.098.707.293l7 7zM5 6a1 1 0 100-2 1 1 0 000 2z', badge: 'badge-info', link: '/marketplace' },
  ] : []

  const today = new Date().toLocaleDateString('ar-IQ', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-xs text-gray-400 dark:text-gray-500 font-medium mb-1">{today}</p>
          <h1 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white">{greeting}، {user?.store_name || user?.name || ''}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">هذا ملخص {BRAND.arabicName} السريع لصيدليتك اليوم</p>
        </div>
        <span className="inline-flex items-center gap-2 badge badge-success w-fit">
          <span className="w-1.5 h-1.5 rounded-full bg-success-500" />
          النظام متصل
        </span>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {quickActions.map((a, i) => (
          <Link key={i} to={a.to}
            className={`flex items-center justify-center gap-2.5 py-4 rounded-xl text-white font-bold text-sm shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all ${toneBg[a.tone]}`}>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={a.icon} />
            </svg>
            {a.label}
          </Link>
        ))}
      </div>

      {/* Summary Cards */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="h-28 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="card card-pad text-center py-10 max-w-md mx-auto">
          <p className="text-gray-500 dark:text-gray-400 mb-4 text-sm">تعذر تحميل ملخص اليوم.</p>
          <button onClick={fetchSummary} className="btn-primary btn-md mx-auto">إعادة المحاولة</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((c, i) => (
            <Link key={i} to={c.link} className="card card-pad hover:border-accent-300 hover:shadow-elevated transition-all group">
              <div className="flex items-start justify-between">
                <span className={`inline-flex w-11 h-11 items-center justify-center rounded-xl bg-gray-50 dark:bg-gray-700 text-gray-500 dark:text-gray-300 group-hover:bg-accent-50 dark:group-hover:bg-accent-900/30 group-hover:text-accent-600 transition-colors`}>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d={c.icon} />
                  </svg>
                </span>
                <span className={c.badge}>{c.label.split(' ')[0]}</span>
              </div>
              <p className="font-black text-gray-900 dark:text-white text-2xl mt-4">{c.value}</p>
              <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-1">{c.label}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{c.sub}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
