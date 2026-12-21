import { useState, useEffect } from 'react'
import axios from '../axios'
import { fmtIQD } from '../utils/money'

function Dashboard({ user }) {
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [clients, setClients] = useState([])
  const [supplierStats, setSupplierStats] = useState(null)
  const [expiringProducts, setExpiringProducts] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const canViewSupplier = ['supplier', 'drug_store'].includes(user?.role)
      const requests = [
        axios.get('/products'),
        axios.get('/orders'),
        axios.get('/clients'),
        ...(canViewSupplier ? [axios.get('/supplier/stats')] : []),
        axios.get('/products/expiring-soon')
      ]
      const results = await Promise.allSettled(requests)
      const data = (i) => (results[i]?.status === 'fulfilled' ? results[i].value?.data : [])
      setProducts(data(0))
      setOrders(data(1))
      setClients(data(2))
      setExpiringProducts(data(canViewSupplier ? 4 : 3))
      if (canViewSupplier && results[3]?.status === 'fulfilled') {
        setSupplierStats(results[3].value.data)
      }
    } catch (err) {
      console.error('Dashboard fetch error:', err)
    } finally {
      setLoading(false)
    }
  }

  const totalProducts = products.length
  const totalOrders = orders.length
  const totalClients = clients.length
  const totalDebts = clients.reduce((sum, c) => sum + (parseFloat(c.current_debt) || 0), 0)

  const expiringSoon = expiringProducts
    .filter(p => {
      if (!p.expiry_date) return false
      const diff = new Date(p.expiry_date) - new Date()
      const monthsLeft = diff / (1000 * 60 * 60 * 24 * 30)
      return monthsLeft <= 3 && monthsLeft >= 0
    })
    .slice(0, 5)

  const lowStock = products
    .filter(p => p.quantity <= 5)
    .slice(0, 5)

  const recentOrders = orders.slice(0, 5)

  const todayOrders = orders.filter(o => {
    if (!o.created_at) return false
    const today = new Date()
    const orderDate = new Date(o.created_at)
    return orderDate.toDateString() === today.toDateString()
  })

  // Order workflow pipeline — computed from the already-fetched orders data
  const pipeline = [
    { status: 'pending', label: 'طلبات جديدة', emptyLabel: 'لا توجد طلبات جديدة', hint: 'بانتظار القبول' },
    { status: 'accepted', label: 'مقبولة', emptyLabel: 'لا توجد طلبات مقبولة', hint: 'بانتظار التحضير' },
    { status: 'preparing', label: 'قيد التحضير', emptyLabel: 'لا توجد طلبات قيد التحضير', hint: 'يتم تجهيز الطلب' },
    { status: 'completed', label: 'مكتملة', emptyLabel: 'لا توجد طلبات مكتملة', hint: 'تم تجهيزها' },
    { status: 'delivered', label: 'تم التسليم', emptyLabel: 'لا توجد طلبات مُسلمة', hint: 'وصلت للعميل' },
  ]
  const pipelineCounts = pipeline.map(s => ({
    ...s,
    count: orders.filter(o => o.status === s.status).length,
  }))
  const pendingOrders = pipelineCounts[0].count

  if (loading) {
    return (
      <div className="min-h-screen p-4 lg:p-6" dir="rtl">
        <div className="animate-pulse space-y-6 max-w-7xl mx-auto">
          <div className="h-40 bg-gray-200/50 dark:bg-gray-800 rounded-2xl"></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="card p-6">
                <div className="w-12 h-12 bg-gray-200 dark:bg-gray-700 rounded-xl mb-4"></div>
                <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-24 mb-3"></div>
                <div className="h-7 bg-gray-200 dark:bg-gray-700 rounded w-16"></div>
              </div>
            ))}
          </div>
          <div className="card p-6">
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-40 mb-4"></div>
            <div className="h-24 bg-gray-100 dark:bg-gray-700 rounded-xl"></div>
          </div>
        </div>
      </div>
    )
  }

  const statusBadge = (status) => {
    const map = {
      completed: 'badge-success',
      delivered: 'badge-success',
      pending: 'badge-warning',
      accepted: 'badge-info',
      preparing: 'badge-info',
      rejected: 'badge-danger',
      returned: 'badge-neutral',
      cancelled: 'badge-neutral',
    }
    const labels = {
      completed: 'مكتمل',
      delivered: 'تم التسليم',
      pending: 'قيد الانتظار',
      accepted: 'مقبول',
      preparing: 'قيد التحضير',
      rejected: 'مرفوض',
      returned: 'مرتجع',
      cancelled: 'ملغي',
    }
    const dots = {
      completed: 'bg-success-500',
      delivered: 'bg-success-500',
      pending: 'bg-amber-500',
      accepted: 'bg-accent-500',
      preparing: 'bg-accent-500',
      rejected: 'bg-red-500',
      returned: 'bg-gray-400',
      cancelled: 'bg-gray-400',
    }
    return (
      <span className={`${map[status] || 'badge-neutral'}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${dots[status] || 'bg-gray-400'}`} />
        {labels[status] || status}
      </span>
    )
  }

  const roleLabel = (role) => {
    const map = {
      admin: 'مدير',
      drug_store: 'مذخر',
      supplier: 'مورد',
      pharmacy: 'صيدلية',
      cashier: 'أمين صندوق',
      preparer: 'محضّر',
      delivery: 'توصيل',
    }
    return map[role] || role
  }

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-6" dir="rtl">
      <div className="max-w-7xl mx-auto space-y-6 lg:space-y-8">

        {/* ===== Top: greeting + store name + date + status ===== */}
        <header className="card card-pad flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 lg:w-14 lg:h-14 rounded-2xl bg-accent-600 flex items-center justify-center text-white font-black text-lg shadow-card shrink-0">
              {user?.name?.[0] || user?.email?.[0] || 'د'}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-gray-900 dark:text-gray-100 leading-tight truncate">
                أهلاً، {user?.name || 'مستخدم'}
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                داوماك · لوحة تحكم {roleLabel(user?.role)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="badge badge-neutral">
              {new Date().toLocaleDateString('ar', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </span>
            <span className="badge badge-success">
              <span className="w-1.5 h-1.5 rounded-full bg-success-500 animate-pulse" />
              النظام نشط
            </span>
          </div>
        </header>

        {/* ===== Workflow pipeline ===== */}
        <section>
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">سير العمل</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {pipelineCounts.map((step, idx) => {
              const active = step.status === 'pending' && step.count > 0
              return (
                <div key={step.status} className={`card card-pad relative ${active ? 'ring-2 ring-accent-500/40' : ''}`}>
                  <div className="flex items-center justify-between mb-3">
                    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-xl text-sm font-black ${
                      step.status === 'completed' || step.status === 'delivered'
                        ? 'bg-success-100 text-success-700 dark:bg-success-900/40 dark:text-success-300'
                        : step.status === 'pending'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                          : step.status === 'accepted' || step.status === 'preparing'
                            ? 'bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300'
                            : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                    }`}>
                      {idx + 1}
                    </span>
                    {step.count > 0 && (
                      <span className={`badge ${step.status === 'completed' || step.status === 'delivered' ? 'badge-success' : step.status === 'pending' ? 'badge-warning' : 'badge-info'}`}>
                        {step.count}
                      </span>
                    )}
                  </div>
                  <p className="font-bold text-gray-900 dark:text-gray-100 text-sm mb-1">{step.label}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{step.hint}</p>
                </div>
              )
            })}
          </div>
        </section>

        {/* ===== KPI cards ===== */}
        <section>
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">نظرة عامة</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="card p-3 sm:p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-11 h-11 rounded-xl bg-accent-100 text-accent-600 dark:bg-accent-900/40 dark:text-accent-300 flex items-center justify-center">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400">إجمالي المنتجات</h3>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{totalProducts}</p>
              {lowStock.length > 0 && (
                <p className="text-xs text-amber-600 dark:text-amber-300 font-bold mt-1">{lowStock.length} في نقص مخزون</p>
              )}
            </div>

            <div className="card p-3 sm:p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-11 h-11 rounded-xl bg-success-100 text-success-600 dark:bg-success-900/40 dark:text-success-300 flex items-center justify-center">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                </div>
                <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400">إجمالي الطلبات</h3>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{totalOrders}</p>
              {todayOrders.length > 0 && (
                <p className="text-xs text-success-600 dark:text-success-300 font-bold mt-1">{todayOrders.length} جديد اليوم</p>
              )}
            </div>

            <div className="card p-3 sm:p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-11 h-11 rounded-xl bg-accent-100 text-accent-600 dark:bg-accent-900/40 dark:text-accent-300 flex items-center justify-center">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400">إجمالي العملاء</h3>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{totalClients}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">عملاء مسجلون في النظام</p>
            </div>

            <div className="card p-3 sm:p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-11 h-11 rounded-xl bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300 flex items-center justify-center">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400">إجمالي الديون</h3>
              </div>
              <p className="text-xl sm:text-2xl font-black text-red-600 dark:text-red-400">{fmtIQD(totalDebts)}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">ديون مستحقة على العملاء</p>
            </div>
          </div>
        </section>

        {/* ===== Today's Orders ===== */}
        {todayOrders.length > 0 && (
          <section>
            <div className="flex items-center gap-3 mb-4">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">طلبات اليوم</h2>
              <span className="badge badge-info">{todayOrders.length}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {todayOrders.slice(0, 6).map((order) => (
                <div key={order.id} className="card card-pad">
                  <div className="flex items-start justify-between mb-3">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-900/40 dark:text-accent-300 text-xs font-black">#{order.id}</span>
                    {statusBadge(order.status)}
                  </div>
                  <p className="text-gray-900 dark:text-gray-100 font-semibold text-sm mb-2 truncate">{order.client?.name || order.pharmacy?.name || 'غير معروف'}</p>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-gray-400 dark:text-gray-500">{order.created_at ? new Date(order.created_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                    <span className="text-accent-600 dark:text-accent-300 font-black text-sm">{fmtIQD(order.total_amount)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ===== Attention: Expiring & Low Stock ===== */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
          <div className="card overflow-hidden">
            <div className="p-5 lg:p-6 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">منتجات منتهية قريباً</h3>
              </div>
              <p className="text-sm text-gray-400 dark:text-gray-500 mr-4">تنتهي صلاحيتها خلال 3 أشهر</p>
            </div>
            <div className="p-4 lg:p-6">
              {expiringSoon.length > 0 ? (
                <div className="space-y-3">
                  {expiringSoon.map((p, idx) => {
                    const diff = new Date(p.expiry_date) - new Date()
                    const daysLeft = Math.ceil(diff / (1000 * 60 * 60 * 24))
                    const prodName = p.product?.name || p.name || 'غير معروف'
                    return (
                      <div key={idx} className="flex items-center gap-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/40">
                        <div className="w-9 h-9 rounded-lg bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300 flex items-center justify-center shrink-0">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-gray-900 dark:text-gray-100 text-sm truncate">{prodName}</p>
                          <p className="text-xs text-red-600 dark:text-red-300 font-medium">{daysLeft} يوم متبقي — {p.expiry_date}</p>
                        </div>
                        <span className="badge badge-danger shrink-0">{daysLeft} يوم</span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 py-10">
                  <svg className="w-10 h-10 text-success-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-gray-400 dark:text-gray-500 font-medium">لا توجد منتجات منتهية قريباً</p>
                </div>
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="p-5 lg:p-6 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">نقص مخزون</h3>
              </div>
              <p className="text-sm text-gray-400 dark:text-gray-500 mr-4">منتجات تحتاج إعادة طلب</p>
            </div>
            <div className="p-4 lg:p-6">
              {lowStock.length > 0 ? (
                <div className="space-y-3">
                  {lowStock.map((p, idx) => (
                    <div key={idx} className="flex items-center gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-900/40">
                      <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-gray-900 dark:text-gray-100 text-sm truncate">{p.name}</p>
                        <p className="text-xs text-amber-600 dark:text-amber-300 font-medium">الكمية: {p.quantity}</p>
                      </div>
                      <span className="badge badge-warning shrink-0">منخفض</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 py-10">
                  <svg className="w-10 h-10 text-success-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-gray-400 dark:text-gray-500 font-medium">جميع المنتجات متوفرة بكميات كافية</p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ===== Recent Orders Table ===== */}
        <section className="card overflow-hidden">
          <div className="p-5 lg:p-6 border-b border-gray-100 dark:border-gray-700">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-accent-500" />
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">آخر الطلبات</h3>
            </div>
            <p className="text-sm text-gray-400 dark:text-gray-500 mr-4">أحدث 5 طلبات في النظام</p>
          </div>
          <div className="p-4 lg:p-6">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>العميل</th>
                    <th>الحالة</th>
                    <th>المبلغ</th>
                    <th>التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.length > 0 ? (
                    recentOrders.map((order) => (
                      <tr key={order.id}>
                        <td>
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 text-xs font-bold">{order.id}</span>
                        </td>
                        <td className="font-semibold text-gray-900 dark:text-gray-100">{order.client?.name || order.pharmacy?.name || 'غير معروف'}</td>
                        <td>{statusBadge(order.status)}</td>
                        <td className="text-accent-600 dark:text-accent-300 font-black">{fmtIQD(order.total_amount)}</td>
                        <td className="text-gray-400 dark:text-gray-500 text-sm">{order.created_at ? new Date(order.created_at).toLocaleDateString('ar') : '—'}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" className="py-12 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <svg className="w-10 h-10 text-gray-200 dark:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                          </svg>
                          <p className="text-gray-400 dark:text-gray-500 font-medium">لا توجد طلبات بعد</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

      </div>
    </div>
  )
}

export default Dashboard
