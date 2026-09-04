import { useState, useEffect } from 'react'
import axios from '../axios.js'

function Returns() {
  const [returns, setReturns] = useState([])
  const [returnedOrders, setReturnedOrders] = useState([])
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(null)
  const [showReturnDetails, setShowReturnDetails] = useState(null)
  const [activeTab, setActiveTab] = useState('requests')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [formData, setFormData] = useState({
    order_id: '',
    reason: '',
    status: 'pending',
  })

  const fetchReturns = async () => {
    setLoading(true)
    try {
      const response = await axios.get('/returns')
      setReturns(response.data)
    } catch (err) { console.error(err) } finally { setLoading(false) }
  }

  const fetchReturnedOrders = async () => {
    try {
      const res = await axios.get('/orders')
      const returned = res.data.filter(o => o.status === 'returned')
      const enriched = await Promise.all(returned.map(async (o) => {
        const events = (o.events || []).filter(e => e.event_type === 'order_returned')
        const eventMeta = events.length > 0 ? events[0].meta : null
        return { ...o, return_meta: eventMeta, return_note: events.length > 0 ? events[0].note : '' }
      }))
      setReturnedOrders(enriched)
    } catch (err) { console.error(err) }
  }

  const fetchOrders = async () => {
    try {
      const response = await axios.get('/orders')
      setOrders(response.data)
    } catch (err) { console.error(err) }
  }

  useEffect(() => {
    fetchReturns()
    fetchReturnedOrders()
    fetchOrders()
  }, [])

  const statusMap = {
    pending: 'قيد المراجعة',
    approved: 'مقبول',
    rejected: 'مرفوض'
  }

  const badgeClass = {
    pending: 'badge-warning',
    approved: 'badge-success',
    rejected: 'badge-danger',
  }

  const handleAddSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.post('/returns', formData)
      setShowAddModal(false)
      setFormData({ order_id: '', reason: '', status: 'pending' })
      fetchReturns()
    } catch (err) { console.error(err) }
  }

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.put(`/returns/${showEditModal.id}`, formData)
      setShowEditModal(null)
      setFormData({ order_id: '', reason: '', status: 'pending' })
      fetchReturns()
      fetchReturnedOrders()
    } catch (err) { console.error(err) }
  }

  const handleDelete = async (id) => {
    if (confirm('هل أنت متأكد من حذف هذا طلب الترجيع؟')) {
      try {
        await axios.delete(`/returns/${id}`)
        fetchReturns()
      } catch (err) { console.error(err) }
    }
  }

  const filteredReturns = returns.filter(r => {
    const matchFilter = filter === 'all' || r.status === filter
    const q = search.toLowerCase()
    const matchSearch = !q ||
      String(r.order_id).includes(q) ||
      (r.reason || '').toLowerCase().includes(q) ||
      (statusMap[r.status] || '').includes(q)
    return matchFilter && matchSearch
  })

  const pendingCount = returns.filter(r => r.status === 'pending').length
  const approvedCount = returns.filter(r => r.status === 'approved').length
  const rejectedCount = returns.filter(r => r.status === 'rejected').length

  const kpis = [
    { label: 'إجمالي الطلبات', value: returns.length, color: 'text-gray-900 dark:text-gray-100' },
    { label: 'قيد المراجعة', value: pendingCount, color: 'text-amber-600 dark:text-amber-400' },
    { label: 'مقبول', value: approvedCount, color: 'text-success-600 dark:text-success-400' },
    { label: 'مرفوض', value: rejectedCount, color: 'text-red-600 dark:text-red-400' },
    { label: 'مرتجعات فعلية', value: returnedOrders.length, color: 'text-accent-600 dark:text-accent-400' },
  ]

  const filterTabs = [
    { id: 'all', label: 'الكل' },
    { id: 'pending', label: 'قيد المراجعة' },
    { id: 'approved', label: 'مقبول' },
    { id: 'rejected', label: 'مرفوض' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black text-gray-900 dark:text-gray-100 mb-1">الاسترداد</h1>
        <p className="text-gray-500 dark:text-gray-400">إدارة طلبات استرداد المنتجات وسجل عمليات الاسترداد</p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="card-pad flex flex-col gap-1">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{kpi.label}</span>
            <span className={`text-2xl font-black ${kpi.color}`}>{kpi.value}</span>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {[
          { id: 'requests', label: 'طلبات الاسترداد' },
          { id: 'returned', label: 'سجل الاسترداد' },
        ].map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-2.5 rounded-t-xl font-bold text-sm transition-all border-b-2 -mb-px ${
              activeTab === tab.id
                ? 'border-accent-600 text-accent-600 bg-accent-50 dark:bg-accent-900/20 dark:text-accent-400 dark:border-accent-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-white/5'
            }`}>{tab.label}</button>
        ))}
      </div>

      {activeTab === 'requests' && (
        <>
          {/* Search & Filter */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <svg className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="بحث برقم الطلب أو السبب..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input pr-10"
              />
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {filterTabs.map(f => (
                <button key={f.id} onClick={() => setFilter(f.id)}
                  className={`btn btn-sm ${
                    filter === f.id ? 'btn-primary' : 'btn-outline'
                  }`}>{f.label}</button>
              ))}
            </div>
            <button onClick={() => setShowAddModal(true)} className="btn btn-primary btn-md whitespace-nowrap">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              إضافة طلب ترجيع
            </button>
          </div>

          {/* Table */}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>الطلب</th>
                  <th>السبب</th>
                  <th>الحالة</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={5} className="text-center py-16 text-gray-500 dark:text-gray-400">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-8 h-8 border-3 border-accent-600 border-t-transparent rounded-full animate-spin"></div>
                      <span className="text-sm font-bold">جاري التحميل...</span>
                    </div>
                  </td></tr>
                ) : filteredReturns.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-16">
                    <div className="flex flex-col items-center gap-3 text-gray-400 dark:text-gray-500">
                      <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                      <span className="text-sm font-bold">لا توجد طلبات ترجيع</span>
                    </div>
                  </td></tr>
                ) : (
                  filteredReturns.map((ret, idx) => (
                    <tr key={ret.id}>
                      <td className="text-gray-500 font-semibold text-sm">{idx + 1}</td>
                      <td className="font-bold text-gray-900 dark:text-gray-100">#{ret.order_id}</td>
                      <td className="text-gray-600 dark:text-gray-400 max-w-[200px] truncate">{ret.reason}</td>
                      <td><span className={badgeClass[ret.status] || 'badge-neutral'}>{statusMap[ret.status]}</span></td>
                      <td>
                        <div className="flex gap-2">
                          <button onClick={() => { setShowEditModal(ret); setFormData({ order_id: ret.order_id, reason: ret.reason, status: ret.status }) }}
                            className="btn btn-ghost btn-sm text-accent-600 hover:text-accent-700 dark:text-accent-400">تعديل</button>
                          <button onClick={() => handleDelete(ret.id)}
                            className="btn btn-ghost btn-sm text-red-600 hover:text-red-700 dark:text-red-400">حذف</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'returned' && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>الفاتورة</th>
                  <th>العميل</th>
                  <th>المبلغ</th>
                  <th>الأصناف المرتجعة</th>
                  <th>التاريخ</th>
                  <th>السبب</th>
                  <th>تفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {returnedOrders.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-16">
                    <div className="flex flex-col items-center gap-3 text-gray-400 dark:text-gray-500">
                      <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
                      <span className="text-sm font-bold">لا توجد مرتجعات فعلية</span>
                    </div>
                  </td></tr>
                ) : (
                  returnedOrders.map((o, idx) => {
                    const meta = o.return_meta
                    const items = meta?.items || []
                    const totalReturnValue = meta?.total_return_value || 0
                    return (
                      <tr key={o.id}>
                        <td className="text-gray-500 font-semibold text-sm">{idx + 1}</td>
                        <td className="font-bold text-gray-900 dark:text-gray-100">#{o.id}</td>
                        <td className="text-gray-700 dark:text-gray-300">{o.client?.name || '—'}</td>
                        <td className="text-red-600 dark:text-red-400 font-bold">${parseFloat(totalReturnValue || o.total_amount || 0).toFixed(2)}</td>
                        <td>
                          <div className="text-sm space-y-0.5">
                            {items.slice(0, 3).map((ri, riIdx) => (
                              <div key={riIdx} className="flex items-center gap-1.5">
                                <span className="text-gray-700 dark:text-gray-300">{ri.product_name}</span>
                                <span className="text-gray-400">×{ri.quantity}</span>
                                {ri.is_damaged && <span className="badge-danger text-[10px] px-1.5 py-0">تالف</span>}
                              </div>
                            ))}
                            {items.length > 3 && <span className="text-gray-400 text-xs">+{items.length - 3} أخرى</span>}
                          </div>
                        </td>
                        <td className="text-gray-600 dark:text-gray-400 text-sm">{o.created_at?.split('T')[0]}</td>
                        <td className="text-gray-600 dark:text-gray-400 max-w-[150px] truncate text-sm">{o.return_note || '—'}</td>
                        <td>
                          <button onClick={() => setShowReturnDetails(o)}
                            className="btn btn-outline btn-sm text-accent-600 dark:text-accent-400 border-accent-200 dark:border-accent-700 hover:bg-accent-50 dark:hover:bg-accent-900/20">
                            عرض
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Return Details Modal */}
      {showReturnDetails && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowReturnDetails(null)}>
          <div className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center sticky top-0 bg-white dark:bg-gray-800 rounded-t-2xl z-10">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تفاصيل الاسترداد - فاتورة #{showReturnDetails.id}</h3>
              <button onClick={() => setShowReturnDetails(null)} className="btn btn-ghost btn-sm p-1.5 rounded-lg">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-gray-50 dark:bg-gray-900/40 rounded-xl p-3">
                  <span className="text-gray-500 dark:text-gray-400 text-xs font-bold block mb-1">العميل</span>
                  <span className="font-bold text-gray-900 dark:text-gray-100">{showReturnDetails.client?.name || '—'}</span>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 rounded-xl p-3">
                  <span className="text-gray-500 dark:text-gray-400 text-xs font-bold block mb-1">التاريخ</span>
                  <span className="font-bold text-gray-900 dark:text-gray-100">{showReturnDetails.created_at?.split('T')[0]}</span>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 rounded-xl p-3">
                  <span className="text-gray-500 dark:text-gray-400 text-xs font-bold block mb-1">طريقة الدفع</span>
                  <span className="font-bold text-gray-900 dark:text-gray-100">{showReturnDetails.payment_method}</span>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900/40 rounded-xl p-3">
                  <span className="text-gray-500 dark:text-gray-400 text-xs font-bold block mb-1">إجمالي الفاتورة</span>
                  <span className="font-bold text-gray-900 dark:text-gray-100">${parseFloat(showReturnDetails.total_amount || 0).toFixed(2)}</span>
                </div>
              </div>
              {showReturnDetails.return_note && (
                <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-3 border border-amber-200 dark:border-amber-800">
                  <span className="text-amber-700 dark:text-amber-400 text-xs font-bold block mb-1">سبب الإرجاع</span>
                  <p className="font-bold text-amber-900 dark:text-amber-200">{showReturnDetails.return_note}</p>
                </div>
              )}
              {showReturnDetails.return_meta?.items && (
                <div>
                  <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-2 text-sm">الأصناف المرتجعة</h4>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>المنتج</th>
                          <th className="text-center">الكمية</th>
                          <th className="text-center">السعر</th>
                          <th className="text-center">المجموع</th>
                          <th className="text-center">حالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {showReturnDetails.return_meta.items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="font-semibold text-gray-900 dark:text-gray-100">{item.product_name}</td>
                            <td className="text-center">{item.quantity}</td>
                            <td className="text-center">${parseFloat(item.price).toFixed(2)}</td>
                            <td className="text-center font-bold">${(item.quantity * item.price).toFixed(2)}</td>
                            <td className="text-center">
                              {item.is_damaged ? (
                                <span className="badge-danger">تالف</span>
                              ) : (
                                <span className="badge-success">سليم</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {showReturnDetails.return_meta.debt_refunded > 0 && (
                    <div className="mt-3 bg-accent-50 dark:bg-accent-900/20 rounded-xl p-3 text-sm border border-accent-200 dark:border-accent-800">
                      <span className="text-accent-700 dark:text-accent-300 font-bold">تم تخفيض الدين بقيمة: ${parseFloat(showReturnDetails.return_meta.debt_refunded).toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}
              <button onClick={() => setShowReturnDetails(null)} className="btn btn-outline btn-md w-full">إغلاق</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowAddModal(false)}>
          <div className="card w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">إضافة طلب ترجيع جديد</h3>
              <button onClick={() => setShowAddModal(false)} className="btn btn-ghost btn-sm p-1.5 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleAddSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">الطلب</label>
                <select
                  required value={formData.order_id}
                  onChange={(e) => setFormData({ ...formData, order_id: e.target.value })}
                  className="select"
                >
                  <option value="">اختر الطلب</option>
                  {orders.map(o => <option key={o.id} value={o.id}>#{o.id} - {o.customer_name || o.client?.name || 'عميل'}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">السبب</label>
                <textarea required value={formData.reason} onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  rows={3} className="input" placeholder="السبب..." />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 btn btn-outline btn-md">إلغاء</button>
                <button type="submit" className="flex-1 btn btn-primary btn-md">إضافة الترجيع</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowEditModal(null)}>
          <div className="card w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تعديل طلب الترجيع</h3>
              <button onClick={() => setShowEditModal(null)} className="btn btn-ghost btn-sm p-1.5 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">السبب</label>
                <textarea required value={formData.reason} onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  rows={3} className="input" placeholder="السبب..." />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">الحالة</label>
                <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="select">
                  <option value="pending">قيد المراجعة</option>
                  <option value="approved">مقبول</option>
                  <option value="rejected">مرفوض</option>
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

export default Returns
