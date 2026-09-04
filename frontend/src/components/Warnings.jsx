import { useState, useEffect, useMemo } from 'react'
import axios from '../axios.js'
import { Link } from 'react-router-dom'

function normalizeRole(value) {
  const roleValue = String(value || '').trim().toLowerCase()
  if (['drug_store', 'drugstore', 'مذخر'].includes(roleValue)) return 'drug_store'
  if (['pharmacy', 'صيدلية'].includes(roleValue)) return 'pharmacy'
  if (['store', 'متجر'].includes(roleValue)) return 'store'
  return roleValue
}

function severityOf(status) {
  switch (status) {
    case 'expired': return { level: 'critical', label: 'منتهي', color: 'badge-danger', dot: 'bg-red-500', ring: 'border-red-200 dark:border-red-800', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' }
    case 'critical': return { level: 'warning', label: 'حرج', color: 'badge-warning', dot: 'bg-orange-500', ring: 'border-orange-200 dark:border-orange-800', icon: 'M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z' }
    case 'warning': return { level: 'warning', label: 'تحذير', color: 'badge-warning', dot: 'bg-amber-500', ring: 'border-amber-200 dark:border-amber-800', icon: 'M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z' }
    case 'low': return { level: 'info', label: 'مخزون منخفض', color: 'badge-info', dot: 'bg-accent-500', ring: 'border-accent-200 dark:border-accent-800', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' }
    default: return { level: 'info', label: 'معلوماتي', color: 'badge-info', dot: 'bg-accent-500', ring: 'border-accent-200 dark:border-accent-800', icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z' }
  }
}

function Warnings({ user }) {
  const [expiringProducts, setExpiringProducts] = useState([])
  const [lowStockProducts, setLowStockProducts] = useState([])
  const [criticalShortages, setCriticalShortages] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [onlyCritical, setOnlyCritical] = useState(false)

  const role = normalizeRole(user?.role)
  const inventoryLink = role === 'pharmacy' ? '/pharmacy/inventory' : '/inventory'
  const supplierLink = role === 'pharmacy' ? '/marketplace' : '/supplier/orders'

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [expiringRes, productsRes, shortagesRes] = await Promise.all([
          axios.get('/products/expiring-soon'),
          axios.get('/products'),
          axios.get('/forecasting/critical-shortages')
        ])
        setExpiringProducts(expiringRes.data || [])
        setLowStockProducts(productsRes.data.filter(p => p.quantity <= 5))
        setCriticalShortages(shortagesRes.data || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [])

  const getExpiryStatus = (expiryDate) => {
    if (!expiryDate) return { status: 'good', label: 'جيد' }
    const now = new Date()
    const expiry = new Date(expiryDate)
    const diffTime = expiry - now
    const diffDays = diffTime / (1000 * 60 * 60 * 24)
    const diffMonths = diffTime / (1000 * 60 * 60 * 24 * 30)
    if (diffMonths <= 0) return { status: 'expired', label: 'منتهي', days: 0 }
    if (diffMonths <= 3) return { status: 'critical', label: 'حرج', days: diffDays }
    if (diffMonths <= 6) return { status: 'warning', label: 'تحذير', days: diffDays }
    return { status: 'good', label: 'جيد', days: diffDays }
  }

  const q = searchTerm.toLowerCase()

  const expiringItems = useMemo(() => {
    const rows = expiringProducts
      .filter(b => !searchTerm || b.product?.name?.toLowerCase().includes(q) || b.batch_number?.toLowerCase().includes(q))
      .map(b => {
        const st = getExpiryStatus(b.expiry_date)
        return {
          id: 'exp-' + b.id,
          kind: 'expiry',
          product: b.product?.name || 'غير معروف',
          batch: b.batch_number,
          problem: st.status === 'expired'
            ? 'هذا المنتج منتهي الصلاحية'
            : st.status === 'critical'
              ? `ينتهي خلال ${Math.max(1, Math.round(st.days || 0))} يوم`
              : 'قريب من الانتهاء خلال بضعة أسابيع',
          severity: st.status === 'expired' ? severityOf('expired') : severityOf(st.status === 'critical' ? 'critical' : 'warning'),
          status: st.status,
          qty: b.quantity ?? b.stock_quantity,
          meta: b.expiry_date,
          actions: st.status === 'expired'
            ? [{ label: 'عرض التفاصيل', to: inventoryLink, primary: true }]
            : [{ label: 'عرض المنتج', to: inventoryLink }, { label: 'طلب من المذخر', to: supplierLink }],
        }
      })
    return rows.filter(r => r.status !== 'good')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiringProducts, searchTerm])

  const lowItems = useMemo(() => {
    return lowStockProducts
      .filter(p => !searchTerm || p.name?.toLowerCase().includes(q))
      .map(p => {
        const out = p.quantity <= 0
        return {
          id: 'low-' + p.id,
          kind: 'stock',
          product: p.name,
          batch: null,
          problem: out ? 'نفذ المخزون بالكامل' : `الكمية المتبقية ${p.quantity} تحت الحد الأدنى`,
          severity: severityOf(out ? 'critical' : 'low'),
          status: out ? 'critical' : 'low',
          qty: p.quantity,
          meta: p.expiry_date,
          actions: [{ label: 'إعادة الطلب', to: supplierLink, primary: true }],
        }
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowStockProducts, searchTerm])

  const shortageItems = useMemo(() => {
    return criticalShortages
      .filter(s => !searchTerm || s.product?.name?.toLowerCase().includes(q))
      .map(s => ({
        id: 'sh-' + (s.id || Math.random()),
        kind: 'shortage',
        product: s.product?.name || 'غير معروف',
        batch: null,
        problem: `نقص متوقع خلال ${s.days_left || 0} يوم حسب المبيعات اليومية (${s.daily_velocity || 0})`,
        severity: severityOf('critical'),
        status: 'warning',
        qty: s.total_stock,
        meta: null,
        actions: [{ label: 'إعادة الطلب', to: supplierLink, primary: true }],
      }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criticalShortages, searchTerm])

  const allItems = useMemo(() => {
    const merged = [...expiringItems, ...lowItems, ...shortageItems]
    const order = { critical: 0, warning: 1, info: 2 }
    return merged.sort((a, b) => order[a.severity.level] - order[b.severity.level])
  }, [expiringItems, lowItems, shortageItems])

  const filteredItems = useMemo(() => onlyCritical ? allItems.filter(i => i.severity.level === 'critical') : allItems, [allItems, onlyCritical])

  const expiredCount = expiringProducts.filter(b => getExpiryStatus(b.expiry_date).status === 'expired').length
  const criticalCount = expiringProducts.filter(b => getExpiryStatus(b.expiry_date).status === 'critical').length
  const totalWarnings = expiringItems.length + lowItems.length + shortageItems.length

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-accent-300 dark:border-accent-700 border-t-accent-600 dark:border-t-accent-400 rounded-full animate-spin mx-auto mb-4"></div>
          <span className="text-gray-500 dark:text-gray-400 font-semibold text-sm">جارٍ تحميل التحذيرات...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header — neutral, not alarm-red */}
      <div className="card card-pad">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center text-accent-600 dark:text-accent-400">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white">التحذيرات</h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">ما يحتاج انتباهك اليوم — مع الإجراء المناسب لكل عنصر</p>
            </div>
          </div>
          <span className="badge badge-neutral !px-3 !py-1.5">{totalWarnings} تحذير نشط</span>
        </div>
      </div>

      {/* Search + critical toggle */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="ابحث عن منتج..."
            className="input pr-10"
          />
        </div>
        <button
          onClick={() => setOnlyCritical(v => !v)}
          className={`btn btn-md ${onlyCritical ? 'btn-danger' : 'btn-outline'}`}
        >
          {onlyCritical ? 'عرض الكل' : 'الحرجات فقط'}
        </button>
      </div>

      {/* Severity summary — blue, orange, red, amber (balanced) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="card card-pad flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center">
            <svg className="w-5 h-5 text-accent-600 dark:text-accent-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <div>
            <p className="text-2xl font-black text-accent-700 dark:text-accent-300">{totalWarnings}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">إجمالي التنبيهات</p>
          </div>
        </div>
        <div className="card card-pad flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/40 flex items-center justify-center">
            <svg className="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          </div>
          <div>
            <p className="text-2xl font-black text-red-600 dark:text-red-400">{expiredCount}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">منتهي</p>
          </div>
        </div>
        <div className="card card-pad flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-900/40 flex items-center justify-center">
            <svg className="w-5 h-5 text-orange-600 dark:text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <div>
            <p className="text-2xl font-black text-orange-600 dark:text-orange-400">{criticalCount}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">قريب الانتهاء</p>
          </div>
        </div>
        <div className="card card-pad flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center">
            <svg className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
          </div>
          <div>
            <p className="text-2xl font-black text-amber-600 dark:text-amber-400">{lowItems.length}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">مخزون منخفض</p>
          </div>
        </div>
      </div>

      {/* Needs attention today */}
      <div className="card card-pad">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <h2 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
            <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            يحتاج انتباهك اليوم
          </h2>
          <span className="text-xs text-gray-400 dark:text-gray-500">{filteredItems.length} عنصر</span>
        </div>

        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-14 h-14 rounded-2xl bg-success-100 dark:bg-success-900/40 flex items-center justify-center mb-3">
              <svg className="w-7 h-7 text-success-600 dark:text-success-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <p className="text-gray-500 dark:text-gray-400 font-semibold text-sm">
              {onlyCritical ? 'لا توجد حرجات حالياً — كل شيء تحت السيطرة' : searchTerm ? 'لا توجد نتائج مطابقة' : 'لا يوجد ما يحتاج انتباهك اليوم 🎉'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredItems.map((item) => (
              <div key={item.id} className={`flex flex-col md:flex-row md:items-center gap-3 p-3.5 rounded-xl border bg-white dark:bg-gray-800 ${item.severity.ring}`}>
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${item.severity.dot}`} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-gray-900 dark:text-white truncate">{item.product}</span>
                      <span className={`badge text-[10px] ${item.severity.color}`}>{item.severity.label}</span>
                      {item.batch && <span className="text-[11px] text-gray-400 dark:text-gray-500 font-mono">{item.batch}</span>}
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{item.problem}</p>
                    <div className="flex flex-wrap gap-3 mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
                      {item.qty !== undefined && item.qty !== null && (
                        <span className="inline-flex items-center gap-1"><span className="w-1 h-1 rounded-full bg-gray-300"></span>الكمية المتبقية: <strong className="text-gray-800 dark:text-gray-200">{item.qty}</strong></span>
                      )}
                      {item.meta && (
                        <span className="inline-flex items-center gap-1"><span className="w-1 h-1 rounded-full bg-gray-300"></span>الانتهاء: <strong className="text-gray-800 dark:text-gray-200" dir="ltr">{item.meta}</strong></span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.actions.map((a, i) => a.primary ? (
                    <Link key={i} to={a.to} className="btn btn-primary btn-sm">{a.label}</Link>
                  ) : (
                    <Link key={i} to={a.to} className="btn btn-outline btn-sm">{a.label}</Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detailed breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Expiring details */}
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
              منتهية الصلاحية قريباً
            </h3>
            <span className="badge badge-neutral">{expiringItems.length}</span>
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {expiringItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">{item.product}</div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">{item.meta || '—'} · متبقي {item.qty}</div>
                </div>
                <span className={`badge text-[10px] ${item.severity.color}`}>{item.severity.label}</span>
              </div>
            ))}
            {expiringItems.length === 0 && <p className="text-xs text-gray-400 text-center py-6">لا توجد منتجات قريبة الانتهاء</p>}
          </div>
        </div>

        {/* Shortages details */}
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
              نقص حرج / مخزون منخفض
            </h3>
            <span className="badge badge-neutral">{shortageItems.length + lowItems.length}</span>
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {shortageItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">{item.product}</div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">{item.problem}</div>
                </div>
                <span className={`badge text-[10px] ${item.severity.color}`}>{item.severity.label}</span>
              </div>
            ))}
            {lowItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">{item.product}</div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">متبقي {item.qty} — {item.problem}</div>
                </div>
                <span className={`badge text-[10px] ${item.severity.color}`}>{item.severity.label}</span>
              </div>
            ))}
            {shortageItems.length + lowItems.length === 0 && <p className="text-xs text-gray-400 text-center py-6">لا يوجد نقص أو مخزون منخفض</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Warnings
