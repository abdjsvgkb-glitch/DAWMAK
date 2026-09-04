import { useState, useEffect, useRef } from 'react'
import axios from '../axios'
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement, PointElement, LineElement } from 'chart.js'
import { Bar, Doughnut, Line } from 'react-chartjs-2'
ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement, PointElement, LineElement)

const PERIODS = [
  { key: 'today', label: 'اليوم', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
  { key: 'week', label: 'الأسبوع', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
  { key: 'month', label: 'الشهر', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
  { key: 'year', label: 'السنة', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
  { key: 'all', label: 'الكل', icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z' },
]

const KpiCard = ({ icon, label, value, sub, badge, accent }) => (
  <div className="card p-5 flex flex-col gap-3">
    <div className="flex items-center justify-between">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${accent}`}>
        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={icon} />
        </svg>
      </div>
      {badge && <span className="badge-info">{badge}</span>}
    </div>
    <div>
      <p className="text-xs font-semibold text-gray-500 mb-1">{label}</p>
      <p className="text-2xl font-extrabold text-gray-900 tracking-tight">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </div>
  </div>
)

const MiniStat = ({ label, value, color }) => (
  <div className="card p-4">
    <p className="text-xs font-semibold text-gray-500 mb-1">{label}</p>
    <p className={`text-xl font-extrabold tracking-tight ${color}`}>{value}</p>
  </div>
)

function ReportsDashboard({ user, usdRate }) {
  const [orders, setOrders] = useState([])
  const [products, setProducts] = useState([])
  const [clients, setClients] = useState([])
  const [debts, setDebts] = useState([])
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState('month')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')

  const barRef = useRef(null)
  const doughnutRef = useRef(null)
  const lineRef = useRef(null)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const [ordersRes, productsRes, clientsRes, debtsRes] = await Promise.all([
        axios.get('/orders'),
        axios.get('/products'),
        axios.get('/clients'),
        axios.get('/debts')
      ])
      setOrders(ordersRes.data)
      setProducts(productsRes.data)
      setClients(clientsRes.data)
      setDebts(debtsRes.data)
    } catch (err) {
      console.error('ReportsDashboard fetch error:', err)
    } finally {
      setLoading(false)
    }
  }

  const getPeriodStart = () => {
    const now = new Date()
    switch (period) {
      case 'today':
        return new Date(now.getFullYear(), now.getMonth(), now.getDate())
      case 'week': {
        const d = new Date(now)
        d.setDate(d.getDate() - d.getDay())
        d.setHours(0, 0, 0, 0)
        return d
      }
      case 'month':
        return new Date(now.getFullYear(), now.getMonth(), 1)
      case 'year':
        return new Date(now.getFullYear(), 0, 1)
      default:
        return null
    }
  }

  const getCustomStartDate = () => customStart ? new Date(customStart + 'T00:00:00') : null
  const getCustomEndDate = () => customEnd ? new Date(customEnd + 'T23:59:59') : null

  const isInRange = (dateStr) => {
    if (!dateStr) return true
    const d = new Date(dateStr)
    if (period === 'custom') {
      const cs = getCustomStartDate()
      const ce = getCustomEndDate()
      if (cs && d < cs) return false
      if (ce && d > ce) return false
      return true
    }
    const start = getPeriodStart()
    if (!start) return true
    return d >= start
  }

  const filteredOrders = orders.filter(o => isInRange(o.created_at) && o.status !== 'rejected')
  const completedOrders = filteredOrders.filter(o => o.status === 'completed')
  const pendingOrders = filteredOrders.filter(o => o.status === 'pending')

  const totalSales = completedOrders.reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0)
  const totalDebts = debts.reduce((sum, d) => sum + (parseFloat(d.amount) || 0), 0)
  const totalClients = clients.length
  const avgOrderValue = completedOrders.length > 0 ? totalSales / completedOrders.length : 0

  const cashSales = completedOrders.filter(o => o.payment_method === 'cash')
    .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0)
  const creditSales = completedOrders.filter(o => o.payment_method === 'credit' || o.payment_method === 'partial')
    .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0)

  const productSales = {}
  completedOrders.forEach(order => {
    (order.orderItems || order.order_items || []).forEach(item => {
      const productId = item.product_id || item.product?.id
      const productName = item.product?.name || item.name || `منتج ${productId}`
      if (!productSales[productId]) {
        productSales[productId] = { id: productId, name: productName, quantity: 0, revenue: 0 }
      }
      productSales[productId].quantity += item.quantity || 0
      productSales[productId].revenue += (parseFloat(item.price) || 0) * (item.quantity || 0)
    })
  })

  const topProducts = Object.values(productSales)
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5)

  const getMonthlySalesData = () => {
    const now = new Date()
    const months = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push({ year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleDateString('ar', { month: 'long', year: 'numeric' }) })
    }
    const salesByMonth = months.map(m => {
      return orders
        .filter(o => o.status === 'completed' && o.created_at)
        .filter(o => {
          const od = new Date(o.created_at)
          return od.getFullYear() === m.year && od.getMonth() === m.month
        })
        .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0)
    })
    return {
      labels: months.map(m => m.label),
      datasets: [{
        label: 'المبيعات ($)',
        data: salesByMonth,
        backgroundColor: salesByMonth.map(v =>
          v > 0
            ? 'rgba(99, 102, 241, 0.6)'
            : 'rgba(203, 213, 225, 0.3)'
        ),
        borderColor: 'rgba(99, 102, 241, 1)',
        borderWidth: 2,
        borderRadius: 8,
        borderSkipped: false,
      }]
    }
  }

  const getStatusDistributionData = () => {
    const statuses = ['pending', 'completed', 'rejected', 'returned']
    const counts = statuses.map(s => orders.filter(o => o.status === s).length)
    return {
      labels: ['قيد الانتظار', 'مكتمل', 'مرفوض', 'مرتجع'],
      datasets: [{
        data: counts,
        backgroundColor: ['rgba(245, 158, 11, 0.85)', 'rgba(16, 185, 129, 0.85)', 'rgba(239, 68, 68, 0.85)', 'rgba(139, 92, 246, 0.85)'],
        borderWidth: 0,
        hoverOffset: 12,
      }]
    }
  }

  const getPaymentMethodData = () => {
    const allCompleted = orders.filter(o => o.status === 'completed')
    const cash = allCompleted.filter(o => o.payment_method === 'cash').length
    const credit = allCompleted.filter(o => o.payment_method === 'credit').length
    const partial = allCompleted.filter(o => o.payment_method === 'partial').length
    return {
      labels: ['نقدي', 'آجل', 'تقسيط'],
      datasets: [{
        data: [cash, credit, partial],
        backgroundColor: ['rgba(16, 185, 129, 0.85)', 'rgba(245, 158, 11, 0.85)', 'rgba(139, 92, 246, 0.85)'],
        borderWidth: 0,
        hoverOffset: 12,
      }]
    }
  }

  const getTopProductsLineData = () => {
    const now = new Date()
    const months = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push({ year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleDateString('ar', { month: 'short' }) })
    }
    const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']
    return {
      labels: months.map(m => m.label),
      datasets: topProducts.map((p, idx) => {
        const data = months.map(m => {
          let qty = 0
          orders.filter(o => o.status === 'completed').forEach(o => {
            if (!o.created_at) return
            const od = new Date(o.created_at)
            if (od.getFullYear() === m.year && od.getMonth() === m.month) {
              ;(o.orderItems || o.order_items || []).forEach(item => {
                const pid = item.product_id || item.product?.id
                if (pid === p.id) {
                  qty += item.quantity || 0
                }
              })
            }
          })
          return qty
        })
        return {
          label: p.name,
          data,
          borderColor: colors[idx % colors.length],
          backgroundColor: colors[idx % colors.length] + '15',
          tension: 0.4,
          pointRadius: 4,
          pointBackgroundColor: colors[idx % colors.length],
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          fill: false,
        }
      })
    }
  }

  const getDayOfWeekData = () => {
    const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
    const counts = Array(7).fill(0)
    completedOrders.forEach(o => {
      if (!o.created_at) return
      const day = new Date(o.created_at).getDay()
      counts[day]++
    })
    return {
      labels: dayNames,
      datasets: [{
        label: 'عدد الطلبات',
        data: counts,
        backgroundColor: 'rgba(16, 185, 129, 0.5)',
        borderColor: 'rgba(16, 185, 129, 1)',
        borderWidth: 2,
        borderRadius: 8,
        borderSkipped: false,
      }]
    }
  }

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: true,
    plugins: {
      legend: { position: 'bottom', labels: { font: { family: 'inherit', size: 11 }, usePointStyle: true, padding: 16, boxWidth: 8 } },
      tooltip: {
        backgroundColor: 'rgba(15, 23, 42, 0.9)',
        titleFont: { family: 'inherit' },
        bodyFont: { family: 'inherit' },
        padding: 12,
        cornerRadius: 12,
        boxPadding: 4,
      }
    },
    scales: { y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' }, ticks: { font: { family: 'inherit' } } }, x: { grid: { display: false }, ticks: { font: { family: 'inherit' } } } },
  }

  const exportCSV = () => {
    const headers = ['رقم الطلب', 'العميل', 'المبلغ', 'طريقة الدفع', 'تاريخ الإنشاء']
    const rows = completedOrders.map(o => [
      o.id,
      o.client?.name || o.client_name || '—',
      parseFloat(o.total_amount || 0).toFixed(2),
      o.payment_method || '—',
      o.created_at ? new Date(o.created_at).toLocaleDateString('ar') : '—'
    ])
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `تقرير_المبيعات_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const printReport = () => {
    const getChartImage = (ref) => {
      if (ref && ref.current && typeof ref.current.toBase64Image === 'function') {
        return ref.current.toBase64Image()
      }
      return ''
    }

    const content = `
      <html dir="rtl">
        <head>
          <title>تقرير المبيعات والديون</title>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; padding: 32px; max-width: 1000px; margin: 0 auto; color: #1e293b; }
            h1 { text-align: center; color: #0f172a; border-bottom: 3px solid #6366f1; padding-bottom: 20px; }
            .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin: 24px 0; }
            .stat-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
            .stat-label { font-size: 13px; color: #94a3b8; }
            .stat-value { font-size: 26px; font-weight: 800; margin-top: 6px; color: #0f172a; }
            table { width: 100%; border-collapse: collapse; margin: 24px 0; border-radius: 12px; overflow: hidden; }
            th, td { border: 1px solid #e2e8f0; padding: 12px; text-align: right; }
            th { background: #f8fafc; font-weight: 700; color: #475569; }
            .chart-container { margin: 32px 0; text-align: center; }
            .chart-container img { max-width: 100%; height: auto; border-radius: 12px; }
            .footer { text-align: center; margin-top: 40px; padding-top: 20px; border-top: 2px solid #e2e8f0; color: #94a3b8; }
          </style>
        </head>
        <body>
          <h1>📊 تقرير المبيعات والديون</h1>
          <p style="text-align:center;color:#94a3b8;">${new Date().toLocaleString('ar')} — ${PERIODS.find(p => p.key === period)?.label || 'مخصصة'}</p>
          <div class="stats-grid">
            <div class="stat-card"><div class="stat-label">إجمالي الطلبات</div><div class="stat-value">${orders.length}</div></div>
            <div class="stat-card"><div class="stat-label">المبيعات (${PERIODS.find(p => p.key === period)?.label || 'مخصصة'})</div><div class="stat-value">$${totalSales.toFixed(2)}</div></div>
            <div class="stat-card"><div class="stat-label">إجمالي الديون</div><div class="stat-value">$${totalDebts.toFixed(2)}</div></div>
            <div class="stat-card"><div class="stat-label">إجمالي العملاء</div><div class="stat-value">${totalClients}</div></div>
          </div>
          <h2 style="color:#0f172a;">🏆 المنتجات الأكثر مبيعاً</h2>
          <table><thead><tr><th>#</th><th>المنتج</th><th>الكمية</th><th>الإيراد</th></tr></thead><tbody>
            ${topProducts.map((p, i) => `<tr><td>${i + 1}</td><td>${p.name}</td><td>${p.quantity}</td><td>$${p.revenue.toFixed(2)}</td></tr>`).join('')}
          </tbody></table>
          <div class="chart-container"><img src="${getChartImage(barRef)}" alt="Monthly Sales Chart" /></div>
          <div class="chart-container"><img src="${getChartImage(doughnutRef)}" alt="Order Status Chart" /></div>
          <div class="chart-container"><img src="${getChartImage(lineRef)}" alt="Top Products Chart" /></div>
          <div class="footer"><p>نظام إدارة الصيدلية</p></div>
        </body>
      </html>
    `
    const w = window.open('', '_blank', 'width=1000,height=1200')
    if (w) {
      w.document.write(content)
      w.document.close()
      w.focus()
      setTimeout(() => { w.print() }, 500)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen p-4 lg:p-6" dir="rtl">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded-2xl w-48 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="card p-5 animate-pulse">
                <div className="w-11 h-11 bg-gray-200 dark:bg-gray-700 rounded-xl mb-3" />
                <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-20 mb-2" />
                <div className="h-7 bg-gray-200 dark:bg-gray-700 rounded w-16" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-5 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-40 mb-4" />
              <div className="h-56 bg-gray-100 dark:bg-gray-700 rounded-xl" />
            </div>
            <div className="card p-5 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-40 mb-4" />
              <div className="h-56 bg-gray-100 dark:bg-gray-700 rounded-full w-48 mx-auto" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  const monthlySalesData = getMonthlySalesData()
  const statusData = getStatusDistributionData()
  const paymentMethodData = getPaymentMethodData()
  const topProductsLineData = getTopProductsLineData()
  const dayOfWeekData = getDayOfWeekData()
  const periodLabel = PERIODS.find(p => p.key === period)?.label || 'مخصص'

  return (
    <div className="min-h-screen p-4 lg:p-6" dir="rtl">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-extrabold text-gray-900 tracking-tight">التقارير</h1>
            <p className="text-sm text-gray-500 mt-1">
              {new Date().toLocaleDateString('ar', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              <span className="mx-2 text-gray-300">|</span>
              إحصائيات وتحليلات شاملة للأداء
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={exportCSV} className="btn-outline btn-sm">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              CSV
            </button>
            <button onClick={printReport} className="btn-primary btn-sm">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              طباعة
            </button>
          </div>
        </div>

        {/* Period Filters */}
        <div className="card p-3">
          <div className="flex flex-wrap items-center gap-2">
            {PERIODS.map(p => (
              <button key={p.key} onClick={() => { setPeriod(p.key); setCustomStart(''); setCustomEnd('') }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  period === p.key
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                }`}>
                <svg className={`w-4 h-4 ${period === p.key ? 'text-white/80' : 'text-gray-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={p.icon} />
                </svg>
                {p.label}
              </button>
            ))}
            <button onClick={() => setPeriod('custom')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                period === 'custom'
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
              }`}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              مخصص
            </button>
            {period === 'custom' && (
              <div className="flex items-center gap-2 mr-2">
                <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)}
                  className="input py-1.5 px-3 text-sm w-auto" />
                <span className="text-gray-400">—</span>
                <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)}
                  className="input py-1.5 px-3 text-sm w-auto" />
              </div>
            )}
          </div>
        </div>

        {/* KPI Summary Cards */}
        <div>
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-5 bg-accent-600 rounded-full" />
            <h2 className="text-lg font-bold text-gray-900">نظرة عامة</h2>
            <span className="badge-neutral">خلال {periodLabel}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard icon="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" label="إجمالي الطلبات" value={orders.length} sub="باستثناء المرفوض" accent="bg-accent-600" />
            <KpiCard icon="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" label="المبيعات" value={`${totalSales.toFixed(2)} $`} sub={`${(totalSales * usdRate).toFixed(0)} د.ع`} badge={periodLabel} accent="bg-success-600" />
            <KpiCard icon="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" label="معدل الطلب" value={`${avgOrderValue.toFixed(2)} $`} sub={`${completedOrders.length} طلب مكتمل`} accent="bg-amber-500" />
            <KpiCard icon="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" label="إجمالي العملاء" value={totalClients} sub="مسجل في النظام" accent="bg-purple-500" />
          </div>
        </div>

        {/* Mini Stats */}
        <div>
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-5 bg-success-500 rounded-full" />
            <h2 className="text-lg font-bold text-gray-900">تفاصيل سريعة</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <MiniStat label="مطلوب للتنفيذ" value={pendingOrders.length} color="text-amber-600" />
            <MiniStat label="مبيعات نقدي" value={`${cashSales.toFixed(2)} $`} color="text-success-600" />
            <MiniStat label="مبيعات آجل" value={`${creditSales.toFixed(2)} $`} color="text-red-600" />
            <MiniStat label="إجمالي الديون" value={`${totalDebts.toFixed(2)} $`} color="text-red-600" />
          </div>
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-5 lg:p-6">
            <div className="mb-4">
              <h3 className="text-base font-bold text-gray-900">المبيعات الشهرية</h3>
              <p className="text-xs text-gray-500 mt-0.5">آخر 6 أشهر</p>
            </div>
            <Bar ref={barRef} data={monthlySalesData} options={chartOptions} />
          </div>
          <div className="card p-5 lg:p-6">
            <div className="mb-4">
              <h3 className="text-base font-bold text-gray-900">حالات الطلبات</h3>
              <p className="text-xs text-gray-500 mt-0.5">توزيع النسب المئوية</p>
            </div>
            <div className="max-w-xs mx-auto">
              <Doughnut ref={doughnutRef} data={statusData} options={{ ...chartOptions, scales: {} }} />
            </div>
          </div>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-5 lg:p-6">
            <div className="mb-4">
              <h3 className="text-base font-bold text-gray-900">طرق الدفع</h3>
              <p className="text-xs text-gray-500 mt-0.5">نقدي / آجل / تقسيط</p>
            </div>
            <div className="max-w-xs mx-auto">
              <Doughnut data={paymentMethodData} options={{ ...chartOptions, scales: {} }} />
            </div>
          </div>
          <div className="card p-5 lg:p-6">
            <div className="mb-4">
              <h3 className="text-base font-bold text-gray-900">أيام الأسبوع</h3>
              <p className="text-xs text-gray-500 mt-0.5">المبيعات حسب اليوم</p>
            </div>
            <Bar data={dayOfWeekData} options={chartOptions} />
          </div>
        </div>

        {/* Top Products Trend */}
        {topProducts.length > 0 && (
          <div className="card p-5 lg:p-6">
            <div className="mb-4">
              <h3 className="text-base font-bold text-gray-900">المنتجات الأكثر مبيعاً</h3>
              <p className="text-xs text-gray-500 mt-0.5">اتجاه مبيعات أفضل 5 منتجات شهرياً</p>
            </div>
            <Line ref={lineRef} data={topProductsLineData} options={chartOptions} />
          </div>
        )}

        {/* Sales Table */}
        <div className="card overflow-hidden">
          <div className="p-5 lg:p-6 border-b border-gray-100 dark:border-gray-700">
            <h3 className="text-base font-bold text-gray-900">المبيعات</h3>
            <p className="text-xs text-gray-500 mt-0.5">الطلبات المكتملة مع تفاصيل المنتجات</p>
          </div>
          <div className="table-wrap border-0 rounded-none">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>المنتجات</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>الإجمالي</th>
                  <th>الدفع</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {completedOrders.length > 0 ? (
                  completedOrders.map((order) => {
                    const items = order.orderItems || order.order_items || []
                    return items.length > 0 ? items.map((item, idx) => (
                      <tr key={`${order.id}-${idx}`}>
                        <td>
                          {idx === 0 && (
                            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-accent-50 dark:bg-accent-900/30 text-accent-700 dark:text-accent-300 text-xs font-bold">
                              {order.id}
                            </span>
                          )}
                        </td>
                        <td className="font-semibold text-gray-900">{item.product?.name || item.name || 'منتج'}</td>
                        <td>
                          <span className="inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded-lg text-gray-700 dark:text-gray-300 text-sm font-bold">
                            {item.quantity || 0}
                          </span>
                        </td>
                        <td className="text-gray-600">{(parseFloat(item.price) || 0).toFixed(2)} $</td>
                        <td className="font-bold text-amber-600">{(parseFloat(item.price) || 0) * (item.quantity || 0)} $</td>
                        <td>
                          {idx === 0 && order.payment_method === 'cash' && <span className="badge-success">نقدي</span>}
                          {idx === 0 && order.payment_method === 'credit' && <span className="badge-warning">آجل</span>}
                          {idx === 0 && order.payment_method === 'partial' && <span className="badge-info">تقسيط</span>}
                          {idx === 0 && !order.payment_method && <span className="text-gray-300">—</span>}
                        </td>
                        <td className="text-gray-400 text-sm">{idx === 0 && order.created_at ? new Date(order.created_at).toLocaleDateString('ar') : ''}</td>
                      </tr>
                    )) : (
                      <tr key={order.id}>
                        <td>
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 text-xs font-bold">
                            {order.id}
                          </span>
                        </td>
                        <td className="font-semibold text-gray-900" colSpan={2}>—</td>
                        <td className="text-gray-600" colSpan={2}>{(parseFloat(order.total_amount) || 0).toFixed(2)} $</td>
                        <td>
                          {order.payment_method === 'cash' && <span className="badge-success">نقدي</span>}
                          {order.payment_method === 'credit' && <span className="badge-warning">آجل</span>}
                          {order.payment_method === 'partial' && <span className="badge-info">تقسيط</span>}
                          {!order.payment_method && <span className="text-gray-300">—</span>}
                        </td>
                        <td className="text-gray-400 text-sm">{order.created_at ? new Date(order.created_at).toLocaleDateString('ar') : '—'}</td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan="7" className="px-6 py-16 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                          <svg className="w-7 h-7 text-gray-300 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                          </svg>
                        </div>
                        <p className="text-gray-500 font-medium text-sm">لا توجد مبيعات مكتملة في هذه الفترة</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Grid: Debts + Top Products */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Debts Table */}
          <div className="card overflow-hidden">
            <div className="p-5 lg:p-6 border-b border-gray-100 dark:border-gray-700">
              <h3 className="text-base font-bold text-gray-900">الديون</h3>
              <p className="text-xs text-gray-500 mt-0.5">حسابات العملاء ونسب الاستخدام</p>
            </div>
            <div className="table-wrap border-0 rounded-none">
              <table className="table">
                <thead>
                  <tr>
                    <th>العميل</th>
                    <th>الديون</th>
                    <th>الحد الائتماني</th>
                    <th>الاستخدام</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.length > 0 ? (
                    clients.map((c) => {
                      const debt = parseFloat(c.current_debt) || 0
                      const limit = parseFloat(c.credit_limit) || 0
                      const usagePct = limit > 0 ? Math.min((debt / limit) * 100, 100) : 0
                      return (
                        <tr key={c.id}>
                          <td className="font-semibold text-gray-900">{c.name}</td>
                          <td className="font-bold text-red-600">{debt.toFixed(2)} $</td>
                          <td className="text-gray-600">{limit.toFixed(2)} $</td>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                                <div className={`h-full rounded-full transition-all duration-500 ${
                                  usagePct > 80 ? 'bg-red-500' : usagePct > 50 ? 'bg-amber-500' : 'bg-success-500'
                                }`} style={{ width: `${usagePct}%` }} />
                              </div>
                              <span className="text-xs font-bold text-gray-500 min-w-[2.5rem] text-left">{usagePct.toFixed(0)}%</span>
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan="4" className="px-6 py-16 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                            <svg className="w-7 h-7 text-gray-300 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                          </div>
                          <p className="text-gray-500 font-medium text-sm">لا يوجد عملاء</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Products Table */}
          <div className="card overflow-hidden">
            <div className="p-5 lg:p-6 border-b border-gray-100 dark:border-gray-700">
              <h3 className="text-base font-bold text-gray-900">الأكثر مبيعاً</h3>
              <p className="text-xs text-gray-500 mt-0.5">أفضل 5 منتجات حسب الكمية</p>
            </div>
            <div className="table-wrap border-0 rounded-none">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>المنتج</th>
                    <th>الكمية</th>
                    <th>الإيراد</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.length > 0 ? (
                    topProducts.map((p, idx) => (
                      <tr key={p.id}>
                        <td>
                          <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-black ${
                            idx === 0 ? 'bg-amber-100 text-amber-700' :
                            idx === 1 ? 'bg-gray-200 text-gray-600' :
                            idx === 2 ? 'bg-orange-100 text-orange-700' :
                            'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                          }`}>{idx + 1}</span>
                        </td>
                        <td className="font-semibold text-gray-900">{p.name}</td>
                        <td>
                          <span className="inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded-lg text-gray-700 dark:text-gray-300 text-sm font-bold">
                            {p.quantity}
                          </span>
                        </td>
                        <td className="font-bold text-amber-600">{p.revenue.toFixed(2)} $</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="px-6 py-16 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                            <svg className="w-7 h-7 text-gray-300 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                            </svg>
                          </div>
                          <p className="text-gray-500 font-medium text-sm">لا توجد منتجات مبيعة بعد</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}

export default ReportsDashboard
