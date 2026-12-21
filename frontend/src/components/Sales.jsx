import { useState, useEffect } from 'react'
import axios from '../axios.js'
import { fmtIQD, fmtUSD } from '../utils/money'

const statusLabels = {
  pending: 'قيد الانتظار',
  accepted: 'مقبولة',
  rejected: 'ملغي',
  preparing: 'قيد التجهيز',
  completed: 'مكتمل',
  returned: 'مُرجعة',
}

const statusBadge = {
  pending: 'badge-warning',
  accepted: 'badge-info',
  rejected: 'badge-danger',
  preparing: 'badge-neutral',
  completed: 'badge-success',
  returned: 'badge-neutral',
}

const printInvoice = (invoice, rate = 1500) => {
  const items = invoice.orderItems || invoice.order_items || []
  const total = parseFloat(invoice.total_amount || invoice.total || 0)
  const paid = parseFloat(invoice.amount_paid || 0)
  const due = parseFloat(invoice.due_amount || 0)
  const change = parseFloat(invoice.change_due || 0)

  const pharmacyName = localStorage.getItem('pharmacy_name') || 'Smart Pharmacy'
  const pharmacyAddress = localStorage.getItem('pharmacy_address') || ''
  const pharmacyPhone = localStorage.getItem('pharmacy_phone') || ''
  const content = `
    <html>
      <head><title>فاتورة #${invoice.id}</title></head>
      <body style="font-family: Arial; padding: 24px; direction: rtl; line-height: 1.6;">
        <div style="border: 2px solid #d97706; padding: 20px; border-radius: 12px;">
          <div style="text-align: center; margin-bottom: 12px; border-bottom: 2px solid #f59e0b; padding-bottom: 12px;">
            <h1 style="margin: 0; color: #d97706; font-size: 24px;">${pharmacyName}</h1>
            ${pharmacyAddress ? `<p style="margin: 2px 0; color: #666; font-size: 12px;">${pharmacyAddress}</p>` : ''}
            ${pharmacyPhone ? `<p style="margin: 2px 0; color: #666; font-size: 12px;">هاتف: ${pharmacyPhone}</p>` : ''}
          </div>
          <h2 style="margin: 0 0 8px; text-align: center;">فاتورة بيع</h2>
          <p style="margin: 4px 0;"><strong>رقم الفاتورة:</strong> #${invoice.id}</p>
          <p style="margin: 4px 0;"><strong>اسم المشتري:</strong> ${invoice.customer_name || invoice.client?.name || '—'}</p>
          <p style="margin: 4px 0;"><strong>طريقة الدفع:</strong> ${invoice.payment_method || 'غير محددة'}</p>
          <p style="margin: 4px 0;"><strong>المدفوع:</strong> ${fmtIQD(paid, rate)}</p>
          <p style="margin: 4px 0;"><strong>المتبقي:</strong> ${fmtIQD(due, rate)}</p>
          <p style="margin: 4px 0;"><strong>الباقي:</strong> ${fmtIQD(change, rate)}</p>
          <p style="margin: 4px 0;"><strong>التاريخ:</strong> ${invoice.created_at || invoice.date || ''}</p>
          <p style="margin: 4px 0;"><strong>الحالة:</strong> ${statusLabels[invoice.status] || invoice.status}</p>
          <hr />
          <table width="100%" border="1" cellspacing="0" cellpadding="6" style="border-collapse: collapse; margin-top: 10px;">
            <tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>
            ${items.map((item) => `<tr><td>${item.product?.name || '—'}</td><td>${item.quantity}</td><td>${fmtIQD(parseFloat(item.price || 0), rate)}</td><td>${fmtIQD(parseFloat(item.price || 0) * parseInt(item.quantity || 0, 10), rate)}</td></tr>`).join('')}
          </table>
          <h3 style="text-align: left; margin-top: 12px;">الإجمالي: ${fmtIQD(total, rate)}</h3>
        </div>
      </body>
    </html>
  `

  const w = window.open('', '_blank', 'width=700,height=900')
  if (w) {
    w.document.write(content)
    w.document.close()
    w.focus()
    setTimeout(() => { w.print(); w.close() }, 300)
  }
}

function Sales({ user, invoices, setInvoices, usdRate }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [showViewModal, setShowViewModal] = useState(null)
  const [showEditModal, setShowEditModal] = useState(null)
  const [editStatus, setEditStatus] = useState('')
  const [showPayModal, setShowPayModal] = useState(null)
  const [payAmount, setPayAmount] = useState('')
  const [paying, setPaying] = useState(false)

  useEffect(() => {
    fetchInvoices()
  }, [])

  const fetchInvoices = async () => {
    try {
      const res = await axios.get('/orders')
      setInvoices(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const handlePayDebt = async () => {
    if (!payAmount || parseFloat(payAmount) <= 0) return alert('يرجى إدخال مبلغ صحيح')
    setPaying(true)
    try {
      await axios.post(`/debts/orders/${showPayModal.id}/pay`, { amount: parseFloat(payAmount) })
      setShowPayModal(null)
      setPayAmount('')
      fetchInvoices()
    } catch (err) {
      alert(err.response?.data?.message || 'فشل الدفع')
    } finally { setPaying(false) }
  }

  const handleEditInvoice = async (e) => {
    e.preventDefault()
    try {
      await axios.put(`/orders/${showEditModal.id}`, { status: editStatus })
      setShowEditModal(null)
      fetchInvoices()
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تعديل الفاتورة')
    }
  }

  const filteredInvoices = (Array.isArray(invoices) ? invoices : []).filter(inv => {
    const matchFilter = filter === 'all' || inv.status === filter
    const q = search.toLowerCase()
    const matchSearch = !q ||
      String(inv.id).includes(q) ||
      (inv.customer_name || inv.client?.name || '').toLowerCase().includes(q) ||
      (inv.status || '').toLowerCase().includes(q)
    return matchFilter && matchSearch
  })

  const totalRevenue = filteredInvoices.reduce((s, i) => s + parseFloat(i.total_amount || i.total || 0), 0)
  const totalPaid = filteredInvoices.reduce((s, i) => s + parseFloat(i.amount_paid || 0), 0)
  const totalDue = filteredInvoices.reduce((s, i) => s + parseFloat(i.due_amount || 0), 0)
  const completedCount = filteredInvoices.filter(i => i.status === 'completed').length
  const pendingCount = filteredInvoices.filter(i => i.status === 'pending').length

  const kpis = [
    { label: 'إجمالي الفواتير', value: filteredInvoices.length, color: 'text-gray-900 dark:text-gray-100' },
    { label: 'الإيرادات', value: fmtIQD(totalRevenue, usdRate), color: 'text-success-600 dark:text-success-400' },
    { label: 'المدفوع', value: fmtIQD(totalPaid, usdRate), color: 'text-accent-600 dark:text-accent-400' },
    { label: 'المستحق', value: fmtIQD(totalDue, usdRate), color: 'text-red-600 dark:text-red-400' },
    { label: 'مكتمل', value: completedCount, color: 'text-success-600 dark:text-success-400' },
    { label: 'قيد الانتظار', value: pendingCount, color: 'text-amber-600 dark:text-amber-400' },
  ]

  const filters = [
    { id: 'all', label: 'الكل' },
    { id: 'completed', label: 'مكتمل' },
    { id: 'pending', label: 'قيد الانتظار' },
    { id: 'rejected', label: 'ملغي' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-black text-gray-900 dark:text-gray-100 mb-1">تقارير المبيعات</h2>
        <p className="text-gray-500 dark:text-gray-400">نظرة عامة على فواتير المبيعات والإيرادات</p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="card-pad flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{kpi.label}</span>
            <span className={`text-xl font-black ${kpi.color}`}>{kpi.value}</span>
          </div>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <svg className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="بحث برقم الفاتورة أو اسم العميل أو الحالة..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input pr-10"
          />
        </div>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {filters.map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`btn btn-sm ${
              filter === f.id ? 'btn-primary' : 'btn-outline'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>رقم</th>
              <th>العميل</th>
              <th>الحالة</th>
              <th>طريقة الدفع</th>
              <th>المبلغ</th>
              <th>التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-16">
                  <div className="flex flex-col items-center gap-3 text-gray-400 dark:text-gray-500">
                    <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                    <span className="text-sm font-bold">لا توجد فواتير</span>
                  </div>
                </td>
              </tr>
            ) : (
              filteredInvoices.map((inv, idx) => (
                <tr
                  key={inv.id}
                  className="cursor-pointer"
                  onClick={() => setShowViewModal(inv)}
                >
                  <td className="text-gray-500 font-semibold text-sm">{idx + 1}</td>
                  <td className="font-bold text-gray-900 dark:text-gray-100">#{inv.id}</td>
                  <td className="text-gray-600 dark:text-gray-400">{inv.customer_name || inv.client?.name || '—'}</td>
                  <td>
                    <span className={statusBadge[inv.status] || 'badge-neutral'}>
                      {statusLabels[inv.status] || inv.status}
                    </span>
                  </td>
                  <td className="text-gray-600 dark:text-gray-400">{inv.payment_method || '—'}</td>
                  <td className="font-black text-accent-700 dark:text-accent-400">{fmtIQD(parseFloat(inv.total_amount || inv.total || 0), usdRate)}</td>
                  <td className="text-gray-600 dark:text-gray-400 text-sm">{inv.created_at?.split('T')[0] || inv.created_at || inv.date}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* View Modal */}
      {showViewModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowViewModal(null)}>
          <div className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center sticky top-0 bg-white dark:bg-gray-800 rounded-t-2xl z-10">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تفاصيل الفاتورة #{showViewModal.id}</h3>
              <button onClick={() => setShowViewModal(null)} className="btn btn-ghost btn-sm p-1.5 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-gray-50 dark:bg-gray-900/40 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-bold mb-1">العميل</p>
                  <p className="font-semibold text-gray-900 dark:text-gray-100 text-sm">{showViewModal.customer_name || showViewModal.client?.name || '—'}</p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-bold mb-1">الحالة</p>
                  <p className="font-semibold text-sm">
                    <span className={statusBadge[showViewModal.status] || 'badge-neutral'}>
                      {statusLabels[showViewModal.status] || showViewModal.status || '—'}
                    </span>
                  </p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-bold mb-1">طريقة الدفع</p>
                  <p className="font-semibold text-gray-900 dark:text-gray-100 text-sm">{showViewModal.payment_method || '—'}</p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-bold mb-1">التاريخ</p>
                  <p className="font-semibold text-gray-900 dark:text-gray-100 text-sm">{showViewModal.created_at?.split('T')[0] || showViewModal.created_at || showViewModal.date}</p>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>المنتج</th>
                      <th>الكمية</th>
                      <th>السعر</th>
                      <th>الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(showViewModal.orderItems || showViewModal.order_items || []).map((item) => (
                      <tr key={item.id || `${item.product_id}-${item.quantity}`}>
                        <td className="text-gray-700 dark:text-gray-300">{item.product?.name || item.name || '—'}</td>
                        <td className="text-gray-700 dark:text-gray-300">{item.quantity}</td>
                        <td className="text-gray-700 dark:text-gray-300">{fmtIQD(parseFloat(item.price || 0), usdRate)}</td>
                        <td className="font-bold text-gray-900 dark:text-gray-100">{fmtIQD(parseFloat(item.price || 0) * item.quantity, usdRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-gray-50 dark:bg-gray-900/40 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-bold mb-1">الإجمالي</p>
                  <p className="font-bold text-gray-900 dark:text-gray-100">{fmtIQD(parseFloat(showViewModal.total_amount || showViewModal.total || 0), usdRate)}</p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-bold mb-1">المدفوع</p>
                  <p className="font-bold text-gray-900 dark:text-gray-100">{fmtIQD(parseFloat(showViewModal.amount_paid || 0), usdRate)}</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {parseFloat(showViewModal.due_amount || 0) > 0 && (
                  <button onClick={() => { setShowPayModal(showViewModal); setPayAmount('') }} className="btn btn-success btn-md">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" /></svg>
                    دفع الدين
                  </button>
                )}
                <button onClick={() => { setEditStatus(showViewModal.status); setShowEditModal(showViewModal); }} className="btn btn-outline btn-md">تعديل</button>
                <button onClick={() => printInvoice(showViewModal, usdRate)} className="btn btn-primary btn-md">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                  طباعة
                </button>
                <button onClick={() => setShowViewModal(null)} className="btn btn-ghost btn-md">إغلاق</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pay Debt Modal */}
      {showPayModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowPayModal(null)}>
          <div className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">دفع الدين - فاتورة #{showPayModal.id}</h3>
              <button onClick={() => setShowPayModal(null)} className="btn btn-ghost btn-sm p-1.5 rounded-lg">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-red-50 dark:bg-red-900/20 rounded-xl p-4 border border-red-200 dark:border-red-800">
                <p className="text-gray-600 dark:text-gray-400 text-sm font-bold mb-1">المبلغ المتبقي</p>
                <p className="text-red-600 dark:text-red-400 font-black text-2xl">{fmtIQD(parseFloat(showPayModal.due_amount || 0), usdRate)}</p>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">المبلغ المدفوع</label>
                <input type="number" step="0.01" min="0.01" max={showPayModal.due_amount} value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="input" autoFocus />
              </div>
              {payAmount && parseFloat(payAmount) > 0 && (
                <div className="bg-success-50 dark:bg-success-900/20 rounded-xl p-3 text-sm border border-success-200 dark:border-success-800">
                  <div className="flex justify-between">
                    <span className="text-gray-600 dark:text-gray-400">المتبقي بعد الدفع:</span>
                    <span className="font-bold text-success-600 dark:text-success-400">{fmtIQD(Math.max(0, parseFloat(showPayModal.due_amount) - parseFloat(payAmount)), usdRate)}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setShowPayModal(null)} className="btn btn-outline btn-md">إلغاء</button>
                <button onClick={handlePayDebt} disabled={paying}
                  className="btn btn-success btn-md">
                  {paying ? 'جاري...' : 'تأكيد الدفع'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowEditModal(null)}>
          <div className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تعديل الفاتورة #{showEditModal.id}</h3>
              <button onClick={() => setShowEditModal(null)} className="btn btn-ghost btn-sm p-1.5 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleEditInvoice} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">حالة الفاتورة</label>
                <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="select">
                  {Object.entries(statusLabels).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowEditModal(null)} className="flex-1 btn btn-outline btn-md">إلغاء</button>
                <button type="submit" className="flex-1 btn btn-primary btn-md">حفظ التعديل</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Sales
