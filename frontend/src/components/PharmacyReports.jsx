import { useState, useEffect } from 'react'
import api from '../axios.js'

export default function PharmacyReports({ user, usdRate }) {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState('today')
  const [stats, setStats] = useState({ total: 0, count: 0, avg: 0, cash: 0, credit: 0 })
  const [invStats, setInvStats] = useState(null)
  const [salesData, setSalesData] = useState(null)

  useEffect(() => { fetchOrders() }, [period])

  const fetchOrders = async () => {
    setLoading(true)
    try {
      const salesRes = await api.get('/pharmacy/reports/sales', { params: { period } })
      const sales = salesRes.data || {}
      setSalesData(sales)
      setStats({
        total: parseFloat(sales.total_revenue || 0),
        count: parseInt(sales.total_orders || 0),
        avg: sales.total_orders ? parseFloat(sales.total_revenue || 0) / sales.total_orders : 0,
        cash: 0,
        credit: 0,
      })
    } catch {
      const res = await api.get('/orders', { params: { per_page: 200 } })
      const all = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : []
      setOrders(all)
      calculateStats(all)
    }
    try {
      const invRes = await api.get('/pharmacy/reports/inventory')
      setInvStats(invRes.data || null)
    } catch {}
    setLoading(false)
  }

  const calculateStats = (list) => {
    const now = new Date()
    let filtered = list

    if (period === 'today') {
      filtered = list.filter((o) => {
        const d = new Date(o.created_at)
        return d.toDateString() === now.toDateString()
      })
    } else if (period === 'week') {
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      filtered = list.filter((o) => new Date(o.created_at) >= weekAgo)
    } else if (period === 'month') {
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      filtered = list.filter((o) => new Date(o.created_at) >= monthAgo)
    }

    const completed = filtered.filter((o) => o.status === 'completed')
    const total = completed.reduce((s, o) => s + parseFloat(o.total_amount || 0), 0)
    const cash = completed.filter((o) => o.payment_method === 'cash').reduce((s, o) => s + parseFloat(o.total_amount || 0), 0)
    const credit = completed.filter((o) => o.payment_method === 'credit').reduce((s, o) => s + parseFloat(o.total_amount || 0), 0)

    setStats({
      total,
      count: completed.length,
      avg: completed.length > 0 ? total / completed.length : 0,
      cash,
      credit,
    })
  }

  const printReport = () => {
    const content = `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>تقرير المبيعات</title>
    <style>
      * { margin:0; padding:0; box-sizing:border-box; }
      body { font-family:'Segoe UI',Tahoma,sans-serif; padding:30px; direction:rtl; }
      h1 { text-align:center; color:#78350f; margin-bottom:20px; }
      table { width:100%; border-collapse:collapse; margin-top:16px; }
      th { background:#1f2937; color:#fff; padding:10px; }
      td, th { padding:8px 12px; border:1px solid #ddd; text-align:center; font-size:13px; }
      .stats { display:flex; gap:16px; justify-content:center; margin-bottom:20px; flex-wrap:wrap; }
      .stat-card { background:#fffbeb; border:1px solid #fbbf24; padding:16px 24px; border-radius:10px; text-align:center; min-width:140px; }
      .stat-card .num { font-size:24px; font-weight:900; color:#78350f; }
      .stat-card .label { font-size:13px; color:#92400e; }
    </style></head><body>
    <h1>تقرير المبيعات</h1>
    <div class="stats">
      <div class="stat-card"><div class="num">${stats.total.toFixed(2)}$</div><div class="label">الإجمالي</div></div>
      <div class="stat-card"><div class="num">${stats.count}</div><div class="label">عدد الفواتير</div></div>
      <div class="stat-card"><div class="num">${stats.avg.toFixed(2)}$</div><div class="label">متوسط الفاتورة</div></div>
    </div>
    <table><thead><tr><th>#</th><th>التاريخ</th><th>العميل</th><th>طريقة الدفع</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th></tr></thead><tbody>
    ${orders.filter(o => o.status === 'completed').map(o => `
      <tr>
        <td>${o.id}</td>
        <td>${new Date(o.created_at).toLocaleDateString('ar-IQ')}</td>
        <td>${o.customer_name || o.client?.name || 'نقدي'}</td>
        <td>${o.payment_method === 'cash' ? 'نقدي' : o.payment_method === 'credit' ? 'آجل' : 'جزئي'}</td>
        <td>${parseFloat(o.total_amount || 0).toFixed(2)}$</td>
        <td>${parseFloat(o.amount_paid || 0).toFixed(2)}$</td>
        <td>${parseFloat(o.due_amount || 0).toFixed(2)}$</td>
      </tr>
    `).join('')}
    </tbody></table></body></html>`

    const win = window.open('', '_blank')
    if (win) { win.document.write(content); win.document.close(); win.print() }
  }

  const periodLabels = { today: 'اليوم', week: 'آخر 7 أيام', month: 'آخر 30 يوم', all: 'الكل' }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">التقارير</h2>
        <button onClick={printReport} className="btn-success btn-md">طباعة</button>
      </div>

      {/* Period Tabs */}
      <div className="flex gap-2">
        {Object.entries(periodLabels).map(([key, label]) => (
          <button key={key} onClick={() => setPeriod(key)}
            className={`px-4 py-2 rounded-xl font-semibold text-sm transition-all ${period === key ? 'bg-accent-600 text-white shadow-soft' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50'}`}
          >{label}</button>
        ))}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card p-5 text-center">
          <div className="text-2xl md:text-3xl font-bold text-accent-600">{stats.total.toFixed(2)}$</div>
          <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">إجمالي المبيعات</div>
        </div>
        <div className="card p-5 text-center">
          <div className="text-2xl md:text-3xl font-bold text-brand-600 dark:text-brand-400">{stats.count}</div>
          <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">عدد الفواتير</div>
        </div>
        <div className="card p-5 text-center">
          <div className="text-2xl md:text-3xl font-bold text-success-600">{stats.avg.toFixed(2)}$</div>
          <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">متوسط الفاتورة</div>
        </div>
        <div className="card p-5 text-center">
          <div className="text-2xl md:text-3xl font-bold text-accent-600">{(stats.total * (usdRate || 1500)).toLocaleString()} د.ع</div>
          <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">بالدينار</div>
        </div>
      </div>

      {/* Top Products */}
      {salesData?.top_products?.length > 0 && (
        <div className="card-pad">
          <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3">الأكثر مبيعاً</h3>
          <div className="space-y-2">
            {salesData.top_products.map((p, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-700/40 rounded-xl">
                <span className="font-semibold text-gray-800 dark:text-gray-200">{i + 1}. {p.name}</span>
                <span className="text-sm text-gray-500 dark:text-gray-400">{p.quantity} قطعة — {parseFloat(p.revenue).toFixed(2)}$</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inventory KPIs */}
      {invStats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card p-5 text-center">
            <div className="text-2xl md:text-3xl font-bold text-brand-600 dark:text-brand-400">{invStats.total_items}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">إجمالي القطع</div>
          </div>
          <div className="card p-5 text-center">
            <div className="text-2xl md:text-3xl font-bold text-success-600">{invStats.total_products}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">منتجات متوفرة</div>
          </div>
          <div className="card p-5 text-center">
            <div className="text-2xl md:text-3xl font-bold text-warning-700 dark:text-amber-400">{invStats.low_stock_count}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">مخزون منخفض</div>
          </div>
          <div className="card p-5 text-center">
            <div className="text-2xl md:text-3xl font-bold text-red-600">{invStats.expiring_count}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">قريب الانتهاء</div>
          </div>
        </div>
      )}

      {/* Expiring Items Table */}
      {invStats?.expiring_items?.length > 0 && (
        <div className="card-pad">
          <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3">منتجات قريبة من الانتهاء</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="text-right">المنتج</th>
                  <th className="text-center">الرقم التسلسلي</th>
                  <th className="text-center">تاريخ الانتهاء</th>
                  <th className="text-center">الكمية</th>
                </tr>
              </thead>
              <tbody>
                {invStats.expiring_items.map((item, i) => (
                  <tr key={i}>
                    <td>{item.product_name}</td>
                    <td className="text-center text-gray-500 dark:text-gray-400">{item.batch_number}</td>
                    <td className="text-center"><span className="badge-danger">{item.expiry_date}</span></td>
                    <td className="text-center">{item.stock_quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Low Stock Table */}
      {invStats?.low_stock_items?.length > 0 && (
        <div className="card-pad">
          <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3">مخزون منخفض</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="text-right">المنتج</th>
                  <th className="text-center">الكمية الحالية</th>
                  <th className="text-center">الحد الأدنى</th>
                </tr>
              </thead>
              <tbody>
                {invStats.low_stock_items.map((item, i) => (
                  <tr key={i}>
                    <td>{item.product_name}</td>
                    <td className="text-center"><span className="badge-warning">{item.stock_quantity}</span></td>
                    <td className="text-center text-gray-500 dark:text-gray-400">{item.threshold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Orders Table */}
      {loading ? (
        <div className="card-pad">
          <p className="text-gray-500 dark:text-gray-400 text-center py-6">جاري التحميل...</p>
        </div>
      ) : (
        <div className="card-pad">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="text-right">#</th>
                  <th className="text-right">التاريخ</th>
                  <th className="text-right">العميل</th>
                  <th className="text-center">طريقة الدفع</th>
                  <th className="text-center">الإجمالي</th>
                  <th className="text-center">المدفوع</th>
                  <th className="text-center">المتبقي</th>
                </tr>
              </thead>
              <tbody>
                {orders.filter((o) => o.status === 'completed').map((o) => (
                  <tr key={o.id}>
                    <td>{o.id}</td>
                    <td className="text-gray-500 dark:text-gray-400">{new Date(o.created_at).toLocaleDateString('ar-IQ')}</td>
                    <td>{o.customer_name || o.client?.name || 'نقدي'}</td>
                    <td className="text-center">
                      {o.payment_method === 'cash' ? (
                        <span className="badge-success">نقدي</span>
                      ) : o.payment_method === 'credit' ? (
                        <span className="badge-info">آجل</span>
                      ) : (
                        <span className="badge-warning">جزئي</span>
                      )}
                    </td>
                    <td className="text-center font-bold">{parseFloat(o.total_amount || 0).toFixed(2)}$</td>
                    <td className="text-center text-success-600">{parseFloat(o.amount_paid || 0).toFixed(2)}$</td>
                    <td className="text-center text-red-600">{parseFloat(o.due_amount || 0).toFixed(2)}$</td>
                  </tr>
                ))}
                {orders.filter((o) => o.status === 'completed').length === 0 && (
                  <tr><td colSpan="7" className="text-center text-gray-500 dark:text-gray-400 py-8">لا توجد مبيعات في هذه الفترة.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
