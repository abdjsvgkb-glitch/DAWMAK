import { useState, useEffect } from 'react'
import axios from '../axios.js'

function Debt({ user, usdRate }) {
  const [clients, setClients] = useState([])
  const [debts, setDebts] = useState([])
  const [orderDebts, setOrderDebts] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('active-debts')
  const [showAddDebtModal, setShowAddDebtModal] = useState(false)
  const [showEditDebtModal, setShowEditDebtModal] = useState(null)
  const [showPayModal, setShowPayModal] = useState(null)
  const [showDeleteModal, setShowDeleteModal] = useState(null)
  const [formData, setFormData] = useState({
    client_id: '',
    amount: '',
    notes: '',
    status: 'unpaid',
  })
  const [payAmount, setPayAmount] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [showClientHistory, setShowClientHistory] = useState(null)
  const [clientHistory, setClientHistory] = useState([])
  const [clientHistoryLoading, setClientHistoryLoading] = useState(false)
  const [paying, setPaying] = useState(false)

  const rate = usdRate || 1500
  const fmtIQD = (v) => `${Math.round((parseFloat(v) || 0) * rate).toLocaleString('en-US')} د.ع`
  const fmtUSD = (v) => `$${parseFloat(v || 0).toFixed(2)}`

  useEffect(() => {
    Promise.all([fetchClients(), fetchDebts(), fetchOrderDebts()]).finally(() => setLoading(false))
  }, [])

  const fetchClients = async () => {
    try {
      const res = await axios.get('/clients')
      setClients(res.data)
    } catch (err) { console.error(err) }
  }

  const fetchDebts = async () => {
    try {
      const res = await axios.get('/debts')
      setDebts(res.data)
    } catch (err) { console.error(err) }
  }

  const fetchOrderDebts = async () => {
    try {
      const res = await axios.get('/debts/orders')
      setOrderDebts(res.data)
    } catch (err) { console.error(err) }
  }

  const allDebts = [...debts, ...orderDebts].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  const fetchClientHistory = async (clientId) => {
    setClientHistoryLoading(true)
    setClientHistory([])
    try {
      const res = await axios.get('/orders')
      setClientHistory(res.data.filter(o => o.client_id === clientId))
    } catch (err) { console.error(err) } finally { setClientHistoryLoading(false) }
  }

  const handleAddDebt = async (e) => {
    e.preventDefault()
    try {
      await axios.post('/debts', {
        client_id: parseInt(formData.client_id),
        amount: parseFloat(formData.amount),
        notes: formData.notes,
        status: formData.status,
      })
      setShowAddDebtModal(false)
      setFormData({ client_id: '', amount: '', notes: '', status: 'unpaid' })
      await Promise.all([fetchClients(), fetchDebts()])
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ')
    }
  }

  const handleEditDebt = async (e) => {
    e.preventDefault()
    try {
      await axios.put(`/debts/${showEditDebtModal.id}`, {
        amount: parseFloat(formData.amount),
        notes: formData.notes,
        status: formData.status,
      })
      setShowEditDebtModal(null)
      await Promise.all([fetchClients(), fetchDebts()])
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ')
    }
  }

  const handlePay = async () => {
    if (!payAmount || parseFloat(payAmount) <= 0) {
      alert('يرجى إدخال مبلغ صحيح')
      return
    }
    setPaying(true)
    try {
      const amountUsd = Math.round((parseFloat(payAmount) / rate) * 100) / 100
      const isOrderDebt = String(showPayModal.id).startsWith('order_')
      if (isOrderDebt) {
        await axios.post(`/debts/orders/${showPayModal.order_id}/pay`, {
          amount: amountUsd,
        })
      } else {
        const remaining = parseFloat(showPayModal.amount) - amountUsd
        const newStatus = remaining <= 0 ? 'paid' : 'partial'
        await axios.put(`/debts/${showPayModal.id}`, {
          amount: remaining <= 0 ? 0 : remaining,
          notes: showPayModal.notes,
          status: newStatus,
        })
      }
      setShowPayModal(null)
      setPayAmount('')
      await Promise.all([fetchClients(), fetchDebts(), fetchOrderDebts()])
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ')
    } finally { setPaying(false) }
  }

  const handleDelete = async () => {
    try {
      await axios.delete(`/debts/${showDeleteModal}`)
      setShowDeleteModal(null)
      await Promise.all([fetchClients(), fetchDebts()])
    } catch (err) { console.error(err) }
  }

  const activeDebts = allDebts.filter(d => d.status !== 'paid')
  const filteredDebts = activeDebts.filter(d => {
    if (!searchTerm) return true
    const t = searchTerm.toLowerCase()
    const clientName = (clients.find(c => c.id === d.client_id) || d.client || {}).name || ''
    return clientName.toLowerCase().includes(t)
      || String(d.amount).includes(t)
      || String(d.order_id || '').includes(t)
      || (d.notes || '').toLowerCase().includes(t)
  })
  const totalDebt = activeDebts.reduce((s, d) => s + parseFloat(d.amount || 0), 0)
  const totalCollected = allDebts.filter(d => d.status === 'paid').reduce((s, d) => s + parseFloat(d.amount || 0), 0)
  const totalClientsWithDebt = new Set(activeDebts.map(d => d.client_id)).size

  const statusBadge = (status) => {
    const map = {
      unpaid: 'badge-danger',
      partial: 'badge-warning',
      paid: 'badge-success',
    }
    const labels = { unpaid: 'غير مدفوع', partial: 'مدفوع جزئياً', paid: 'مدفوع' }
    return (
      <span className={map[status] || 'badge-neutral'}>
        {labels[status] || status}
      </span>
    )
  }

  const LoadingSkeleton = ({ cols }) => (
    <tr>
      <td colSpan={cols} className="px-6 py-16 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-accent-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-400 font-medium">جارٍ تحميل البيانات...</p>
        </div>
      </td>
    </tr>
  )

  const EmptyState = ({ icon, message, sub }) => (
    <tr>
      <td colSpan={8} className="px-6 py-16 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
            {icon}
          </div>
          <p className="text-gray-500 font-semibold">{message}</p>
          {sub && <p className="text-gray-400 text-sm">{sub}</p>}
        </div>
      </td>
    </tr>
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-gray-900 dark:text-gray-100">إدارة الديون</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">متابعة الديون النشطة والمدفوعات — تشمل ديون الفواتير الآجلة</p>
        </div>
        <button onClick={() => setShowAddDebtModal(true)} className="btn-primary btn-md">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
          إضافة دين جديد
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card-pad">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-900/30 flex items-center justify-center">
              <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide">إجمالي الديون النشطة</span>
          </div>
          <p className="text-2xl font-extrabold text-red-600">{fmtIQD(totalDebt)}</p>
        </div>

        <div className="card-pad">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-accent-50 dark:bg-accent-900/30 flex items-center justify-center">
              <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide">العملاء المدينون</span>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 dark:text-gray-100">{totalClientsWithDebt}</p>
        </div>

        <div className="card-pad">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-success-50 dark:bg-success-900/30 flex items-center justify-center">
              <svg className="w-5 h-5 text-success-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide">إجمالي المحصل</span>
          </div>
          <p className="text-2xl font-extrabold text-success-600">{fmtIQD(totalCollected)}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200 dark:border-gray-700">
        <div className="flex gap-1">
          {[
            { id: 'active-debts', label: 'الديون النشطة' },
            { id: 'clients-tab', label: 'العملاء' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-3 text-sm font-bold border-b-2 transition-all -mb-px ${
                activeTab === tab.id
                  ? 'border-accent-600 text-accent-600 dark:text-accent-400 dark:border-accent-400'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Active Debts Tab */}
      {activeTab === 'active-debts' && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">الديون النشطة</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">تشمل الديون المسجلة مباشرة والديون الناتجة عن الفواتير الآجلة</p>
          </div>
          <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-700/50">
            <div className="relative">
              <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="ابحث باسم العميل، المبلغ، رقم الفاتورة..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input pr-10"
              />
            </div>
          </div>
          <div className="table-wrap rounded-none border-0 border-t border-gray-200 dark:border-gray-700">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>العميل</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th>المصدر</th>
                  <th>التاريخ</th>
                  <th>ملاحظات</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <LoadingSkeleton cols={8} />
                ) : filteredDebts.length === 0 ? (
                  <EmptyState
                    icon={<svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>}
                    message={searchTerm ? 'لا توجد نتائج للبحث' : 'لا توجد ديون نشطة'}
                    sub={searchTerm ? 'جرّب تغيير مصطلح البحث' : 'لم يتم تسجيل أي دين بعد'}
                  />
                ) : (
                  filteredDebts.map((debt, idx) => {
                    const client = clients.find(c => c.id === debt.client_id) || debt.client || { name: '—' }
                    const isOrderDebt = String(debt.id).startsWith('order_')
                    return (
                      <tr key={debt.id}>
                        <td className="text-gray-400 font-medium text-xs">{idx + 1}</td>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-accent-50 dark:bg-accent-900/30 flex items-center justify-center text-accent-600 font-bold text-sm flex-shrink-0">
                              {client.name?.charAt(0) || '—'}
                            </div>
                            <span className="font-bold text-gray-900 dark:text-gray-100 text-sm">{client.name}</span>
                          </div>
                        </td>
                        <td>
                          <span className="font-extrabold text-base text-red-600 dark:text-red-400">{fmtIQD(debt.amount)}</span>
                          {isOrderDebt && debt.total_amount && (
                            <div className="text-[11px] text-gray-400 mt-0.5">إجمالي الفاتورة: {fmtIQD(debt.total_amount)}</div>
                          )}
                        </td>
                        <td>{statusBadge(debt.status)}</td>
                        <td>
                          {isOrderDebt ? (
                            <span className="badge-info">فاتورة #{debt.order_id}</span>
                          ) : (
                            <span className="badge-neutral">دين مباشر</span>
                          )}
                        </td>
                        <td className="text-gray-500 dark:text-gray-400 text-sm whitespace-nowrap">{debt.created_at?.split('T')[0] || debt.created_at}</td>
                        <td className="text-gray-500 dark:text-gray-400 text-sm max-w-[160px] truncate">{isOrderDebt ? debt.notes : (debt.notes || '—')}</td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => { setShowPayModal(debt); setPayAmount('') }}
                              className="btn-sm bg-success-50 text-success-700 hover:bg-success-100 dark:bg-success-900/30 dark:text-success-300 rounded-lg font-semibold text-xs"
                            >
                              دفع
                            </button>
                            {!isOrderDebt && (
                              <>
                                <button
                                  onClick={() => {
                                    setFormData({ client_id: debt.client_id, amount: debt.amount, notes: debt.notes || '', status: debt.status })
                                    setShowEditDebtModal(debt)
                                  }}
                                  className="btn-sm bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-300 rounded-lg font-semibold text-xs"
                                >
                                  تعديل
                                </button>
                                <button
                                  onClick={() => setShowDeleteModal(debt.id)}
                                  className="btn-sm bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300 rounded-lg font-semibold text-xs"
                                >
                                  حذف
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Clients Tab */}
      {activeTab === 'clients-tab' && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">قائمة العملاء</h3>
          </div>
          <div className="table-wrap rounded-none border-0 border-t border-gray-200 dark:border-gray-700">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>العميل</th>
                  <th>الهاتف</th>
                  <th>الديون الحالية</th>
                  <th>الحد الائتماني</th>
                  <th>استخدام الائتمان</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <LoadingSkeleton cols={7} />
                ) : (
                  clients.map((client, idx) => {
                    const debt = parseFloat(client.current_debt || 0)
                    const limit = parseFloat(client.credit_limit || 0)
                    const usagePct = limit > 0 ? Math.min((debt / limit) * 100, 100) : 0
                    const barColor = usagePct >= 90 ? 'bg-red-500' : usagePct >= 60 ? 'bg-amber-500' : 'bg-success-500'
                    return (
                      <tr key={client.id}>
                        <td className="text-gray-400 font-medium text-xs">{idx + 1}</td>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-accent-50 dark:bg-accent-900/30 flex items-center justify-center text-accent-600 font-bold text-sm flex-shrink-0">
                              {client.name?.charAt(0)}
                            </div>
                            <span className="font-bold text-gray-900 dark:text-gray-100 text-sm">{client.name}</span>
                          </div>
                        </td>
                        <td className="text-gray-500 dark:text-gray-400 text-sm">{client.phone || '—'}</td>
                        <td>
                          <span className={`font-extrabold text-base ${debt > 0 ? 'text-red-600 dark:text-red-400' : 'text-success-600 dark:text-success-400'}`}>
                            {fmtIQD(debt)}
                          </span>
                        </td>
                        <td className="text-gray-600 dark:text-gray-300 font-semibold text-sm">{fmtIQD(limit)}</td>
                        <td>
                          <div className="flex items-center gap-2.5 min-w-[120px]">
                            <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${usagePct}%` }} />
                            </div>
                            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 min-w-[36px] text-left">{usagePct.toFixed(0)}%</span>
                          </div>
                        </td>
                        <td>
                          <button
                            onClick={() => { setShowClientHistory(client.id); fetchClientHistory(client.id) }}
                            className="btn-sm bg-accent-50 text-accent-700 hover:bg-accent-100 dark:bg-accent-900/30 dark:text-accent-300 rounded-lg font-semibold text-xs"
                          >
                            السجل
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Debt Modal */}
      {showAddDebtModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowAddDebtModal(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/60 dark:border-gray-700/60" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">إضافة دين جديد</h3>
              <button onClick={() => setShowAddDebtModal(false)} className="btn-ghost btn-sm !px-2 !py-1 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6">
              <form onSubmit={handleAddDebt} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">العميل</label>
                  <select
                    value={formData.client_id}
                    onChange={(e) => setFormData({ ...formData, client_id: e.target.value })}
                    required
                    className="select"
                  >
                    <option value="">اختر العميل...</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">المبلغ (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                    className="input"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">ملاحظات</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={3}
                    className="input resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowAddDebtModal(false)} className="btn-outline btn-md">
                    إلغاء
                  </button>
                  <button type="submit" className="btn-primary btn-md">
                    إضافة الدين
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Debt Modal */}
      {showEditDebtModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowEditDebtModal(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/60 dark:border-gray-700/60" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تعديل الدين</h3>
              <button onClick={() => setShowEditDebtModal(null)} className="btn-ghost btn-sm !px-2 !py-1 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6">
              <form onSubmit={handleEditDebt} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">المبلغ (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                    className="input"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">الحالة</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="select"
                  >
                    <option value="unpaid">غير مدفوع</option>
                    <option value="partial">مدفوع جزئياً</option>
                    <option value="paid">مدفوع</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">ملاحظات</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={3}
                    className="input resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowEditDebtModal(null)} className="btn-outline btn-md">
                    إلغاء
                  </button>
                  <button type="submit" className="btn-primary btn-md">
                    حفظ التغييرات
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Pay Modal */}
      {showPayModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowPayModal(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-md border border-gray-200/60 dark:border-gray-700/60" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تسجيل دفع</h3>
              <button onClick={() => setShowPayModal(null)} className="btn-ghost btn-sm !px-2 !py-1 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              {showPayModal.type === 'order' && showPayModal.order_id && (
                <div className="bg-accent-50 dark:bg-accent-900/20 border border-accent-200 dark:border-accent-800 rounded-xl p-3.5 text-sm space-y-1">
                  <p className="font-bold text-accent-700 dark:text-accent-300">فاتورة #{showPayModal.order_id}</p>
                  <p className="text-accent-600 dark:text-accent-400 text-xs">إجمالي الفاتورة: {fmtIQD(showPayModal.total_amount)}</p>
                  <p className="text-accent-600 dark:text-accent-400 text-xs">المدفوع سابقاً: {fmtIQD(showPayModal.amount_paid)}</p>
                </div>
              )}
              <div className="bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-600 dark:text-gray-400">المبلغ المتبقي</span>
                <span className="text-xl font-extrabold text-red-600 dark:text-red-400">{fmtIQD(showPayModal.amount)}</span>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5">المبلغ المدفوع (دينار)</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max={Math.round(parseFloat(showPayModal.amount) * rate)}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="input"
                  autoFocus
                />
                {payAmount && parseFloat(payAmount) > 0 && (
                  <p className="mt-1.5 text-xs text-gray-400">أي ما يعادل {fmtUSD(Math.round((parseFloat(payAmount) / rate) * 100) / 100)}</p>
                )}
              </div>
              {payAmount && parseFloat(payAmount) > 0 && (
                <div className="bg-success-50 dark:bg-success-900/20 rounded-xl px-4 py-3 flex items-center justify-between">
                  <span className="text-sm text-gray-600 dark:text-gray-400">المتبقي بعد الدفع</span>
                  <span className="font-bold text-success-700 dark:text-success-400">{fmtIQD(Math.max(0, parseFloat(showPayModal.amount) - parseFloat(payAmount) / rate))}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setShowPayModal(null)} className="btn-outline btn-md">
                  إلغاء
                </button>
                <button onClick={handlePay} disabled={paying} className="btn-success btn-md">
                  {paying ? 'جاري...' : 'تأكيد الدفع'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowDeleteModal(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-sm border border-gray-200/60 dark:border-gray-700/60" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 text-center">
              <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">حذف الدين</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">هل أنت متأكد من حذف هذا الدين؟ لا يمكن التراجع عن هذا الإجراء.</p>
              <div className="flex justify-center gap-2">
                <button onClick={() => setShowDeleteModal(null)} className="btn-outline btn-md flex-1">
                  إلغاء
                </button>
                <button onClick={handleDelete} className="btn-danger btn-md flex-1">
                  حذف
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Client History Modal */}
      {showClientHistory && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowClientHistory(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-3xl max-h-[85vh] flex flex-col border border-gray-200/60 dark:border-gray-700/60" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center flex-shrink-0">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">سجل مشتريات</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{(clients.find(c => c.id === showClientHistory) || {}).name || '...'}</p>
              </div>
              <button onClick={() => setShowClientHistory(null)} className="btn-ghost btn-sm !px-2 !py-1 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              {clientHistoryLoading ? (
                <div className="flex justify-center py-16">
                  <div className="w-10 h-10 border-4 border-accent-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : clientHistory.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-16">
                  <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                    <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <p className="text-gray-500 font-semibold">لا توجد مشتريات لهذا العميل</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>التاريخ</th>
                        <th>المبلغ</th>
                        <th>المدفوع</th>
                        <th>المتبقي</th>
                        <th>الحالة</th>
                        <th>طريقة الدفع</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clientHistory.map((order, idx) => (
                        <tr key={order.id}>
                          <td className="text-gray-400 font-medium text-xs">{idx + 1}</td>
                          <td className="text-gray-900 dark:text-gray-100 text-sm">{order.created_at?.split('T')[0] || order.created_at}</td>
                          <td className="font-extrabold text-gray-900 dark:text-gray-100 text-sm">{fmtIQD(order.total_amount || order.total || 0)}</td>
                          <td className="text-success-600 dark:text-success-400 font-semibold text-sm">{fmtIQD(order.amount_paid || 0)}</td>
                          <td className="text-red-600 dark:text-red-400 font-semibold text-sm">{fmtIQD(order.due_amount || 0)}</td>
                          <td>
                            <span className={`badge ${
                              order.status === 'completed' ? 'badge-success' :
                              order.status === 'returned' ? 'badge-danger' :
                              'badge-warning'
                            }`}>{order.status}</span>
                          </td>
                          <td className="text-gray-500 dark:text-gray-400 text-sm">{order.payment_method || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Debt
