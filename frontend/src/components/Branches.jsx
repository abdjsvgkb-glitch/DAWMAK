import { useState, useEffect } from 'react'
import api from '../axios.js'

const EMPTY = {
  name: '',
  location: '',
  address: '',
  phone: '',
  manager_name: '',
  branch_type: 'branch',
  description: '',
  is_main: false,
}

const TYPE_LABELS = { main: 'الرئيسي', branch: 'فرع', kiosk: 'كشك' }

export default function Branches() {
  const [branches, setBranches] = useState([])
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [stockFor, setStockFor] = useState(null)
  const [stockData, setStockData] = useState(null)

  const fetchAll = async () => {
    setLoading(true)
    try {
      const [bRes, sRes] = await Promise.all([api.get('/branches'), api.get('/branches/summary')])
      setBranches(Array.isArray(bRes.data) ? bRes.data : [])
      setSummary(sRes.data)
    } catch { setBranches([]) }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchAll() }, [])

  const openAdd = () => { setEditing(null); setForm(EMPTY); setModal(true); setMessage('') }
  const openEdit = (b) => {
    setEditing(b)
    setForm({
      name: b.name || '',
      location: b.location || '',
      address: b.address || '',
      phone: b.phone || '',
      manager_name: b.manager_name || '',
      branch_type: b.branch_type || 'branch',
      description: b.description || '',
      is_main: !!b.is_main,
    })
    setModal(true)
    setMessage('')
  }

  const save = async () => {
    setSaving(true); setMessage('')
    try {
      if (editing) {
        await api.put(`/branches/${editing.id}`, form)
      } else {
        await api.post('/branches', form)
      }
      setMessage('✅ تم الحفظ.')
      setModal(false)
      fetchAll()
    } catch (err) {
      setMessage(`❌ ${err.response?.data?.message || 'فشل الحفظ.'}`)
    } finally { setSaving(false) }
  }

  const setMain = async (b) => {
    try {
      await api.post(`/branches/${b.id}/set-main`)
      setMessage('✅ تم تعيين الفرع الرئيسي.')
      fetchAll()
    } catch { setMessage('❌ فشل العملية.') }
  }

  const remove = async (b) => {
    if (!window.confirm(`حذف فرع "${b.name}"؟`)) return
    try {
      await api.delete(`/branches/${b.id}`)
      setMessage('✅ تم الحذف.')
      fetchAll()
    } catch (err) {
      setMessage(`❌ ${err.response?.data?.message || 'فشل الحذف.'}`)
    }
  }

  const openStock = async (b) => {
    setStockFor(b); setStockData(null)
    try {
      const res = await api.get(`/branches/${b.id}/stock`)
      setStockData(res.data)
    } catch { setStockData(null) }
  }

  const field = (key, label, opts = {}) => (
    <div className={opts.className || ''}>
      <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</label>
      <input type={opts.type || 'text'} value={form[key] ?? ''}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        placeholder={opts.placeholder || ''} className="input" />
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center text-accent-600 dark:text-accent-400 text-lg">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">إدارة الفروع</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">الفروع والمخازن والمخزون لكل فرع</p>
          </div>
        </div>
        <button onClick={openAdd} className="btn btn-primary btn-md w-full sm:w-auto">
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
          إضافة فرع
        </button>
      </div>

      {message && (
        <div className={`flex items-center gap-2 p-3 rounded-xl text-sm font-semibold ${
          message.includes('✅')
            ? 'bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 text-success-700 dark:text-success-300'
            : 'bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
        }`}>{message}</div>
      )}

      {/* Summary */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          {[
            { label: 'إجمالي الفروع', value: summary.total_branches, icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4', color: 'bg-accent-100 text-accent-600 dark:bg-accent-900/30 dark:text-accent-400' },
            { label: 'فروع نشطة', value: summary.active_branches, icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z', color: 'bg-success-100 text-success-600 dark:bg-success-900/30 dark:text-success-400' },
            { label: 'إجمالي القطع', value: summary.total_quantity, icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', color: 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400' },
            { label: 'إجمالي الأصناف', value: summary.total_products, icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z', color: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' },
          ].map((s, i) => (
            <div key={i} className="card-pad text-center group hover:shadow-elevated transition-shadow duration-200">
              <div className={`w-10 h-10 rounded-xl ${s.color} flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform`}>
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={s.icon} /></svg>
              </div>
              <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{s.value}</div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      <div className="card-pad">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-10 h-10 border-4 border-accent-200 dark:border-accent-800 border-t-accent-600 dark:border-t-accent-400 rounded-full animate-spin"></div>
            <span className="text-sm text-gray-500 dark:text-gray-400">جاري التحميل...</span>
          </div>
        ) : branches.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
            </div>
            <p className="text-gray-500 dark:text-gray-400 text-sm">لا توجد فروع بعد</p>
            <button onClick={openAdd} className="btn btn-primary btn-sm">أضف فرع الآن</button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="text-right">الفرع</th>
                  <th className="hidden md:table-cell text-right">النوع</th>
                  <th className="hidden sm:table-cell text-center">الموقع / الهاتف</th>
                  <th className="hidden md:table-cell text-center">مدير الفرع</th>
                  <th className="text-center">الأصناف</th>
                  <th className="text-center">القطع</th>
                  <th className="text-center">الحالة</th>
                  <th className="text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {branches.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-900 dark:text-gray-100 text-sm flex items-center gap-1.5">
                          {b.is_main && <span className="badge badge-accent text-[10px]">رئيسي</span>}
                          {b.name}
                        </span>
                      </div>
                      {b.description && <div className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{b.description}</div>}
                    </td>
                    <td className="hidden md:table-cell">
                      <span className="badge badge-neutral">{TYPE_LABELS[b.branch_type] || b.branch_type}</span>
                    </td>
                    <td className="hidden sm:table-cell text-center text-xs text-gray-500 dark:text-gray-400">
                      <div>{b.location || '—'}</div>
                      {b.phone && <div className="text-gray-400 dark:text-gray-500" dir="ltr">{b.phone}</div>}
                    </td>
                    <td className="hidden md:table-cell text-center text-xs text-gray-500 dark:text-gray-400">{b.manager_name || '—'}</td>
                    <td className="text-center text-xs font-semibold text-gray-700 dark:text-gray-300">{b.total_products}</td>
                    <td className="text-center text-xs font-semibold text-accent-600 dark:text-accent-400">{b.total_quantity}</td>
                    <td className="text-center">
                      <span className={`badge ${b.is_active ? 'badge-success' : 'badge-danger'}`}>{b.is_active ? 'نشط' : 'موقوف'}</span>
                    </td>
                    <td className="text-center">
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        {!b.is_main && (
                          <button onClick={() => setMain(b)} className="btn btn-sm bg-success-50 dark:bg-success-900/30 text-success-700 dark:text-success-300 hover:bg-success-100" title="تعيين كرئيسي">رئيسي</button>
                        )}
                        <button onClick={() => openStock(b)} className="btn btn-sm bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-200">المخزون</button>
                        <button onClick={() => openEdit(b)} className="btn btn-sm bg-accent-100 dark:bg-accent-900/30 text-accent-700 dark:text-accent-300 hover:bg-accent-200">تعديل</button>
                        {!b.is_main && (
                          <button onClick={() => remove(b)} className="btn btn-sm bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 hover:bg-red-100">حذف</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setModal(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/80 dark:border-gray-700 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-800 z-10">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">{editing ? 'تعديل فرع' : 'إضافة فرع'}</h3>
              <button onClick={() => setModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">اسم الفرع *</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">نوع الفرع</label>
                  <select value={form.branch_type} onChange={(e) => setForm({ ...form, branch_type: e.target.value })} className="input">
                    <option value="branch">فرع</option>
                    <option value="main">رئيسي</option>
                    <option value="kiosk">كشك</option>
                  </select>
                </div>
                {field('manager_name', 'مدير الفرع')}
                {field('location', 'الموقع')}
                {field('phone', 'الهاتف', { placeholder: 'اختياري' })}
                {field('address', 'العنوان', { type: 'text' })}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">وصف</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows="2" className="input" />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={form.is_main} onChange={(e) => setForm({ ...form, is_main: e.target.checked })} className="w-4 h-4" />
                الفرع الرئيسي
              </label>
            </div>

            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setModal(false)} className="btn btn-outline btn-md flex-1">إلغاء</button>
              <button onClick={save} disabled={saving || !form.name.trim()} className="btn btn-primary btn-md flex-1">
                {saving ? 'جاري...' : 'حفظ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Modal */}
      {stockFor && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setStockFor(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-2xl border border-gray-200/80 dark:border-gray-700 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-800 z-10">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">مخزون {stockFor.name}</h3>
              <button onClick={() => setStockFor(null)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5">
              {!stockData ? (
                <div className="flex justify-center py-10">
                  <div className="w-8 h-8 border-4 border-accent-200 dark:border-accent-800 border-t-accent-600 dark:border-t-accent-400 rounded-full animate-spin"></div>
                </div>
              ) : stockData.stock.length === 0 ? (
                <p className="text-center text-gray-500 dark:text-gray-400 text-sm py-10">لا يوجد مخزون في هذا الفرع</p>
              ) : (
                <>
                  <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400 mb-4">
                    <span className="font-semibold text-gray-700 dark:text-gray-300">{stockData.total_products} صنف</span>
                    <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span>
                    <span>{stockData.total_quantity} قطعة</span>
                  </div>
                  <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                    {stockData.stock.map((s) => (
                      <div key={s.product_id} className="p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">{s.product?.name || 'منتج'}</span>
                          <span className="font-bold text-sm text-accent-600 dark:text-accent-400">{s.total_quantity}</span>
                        </div>
                        {s.batches?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {s.batches.map((b) => (
                              <span key={b.id} className="text-[10px] bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-md px-1.5 py-0.5 text-gray-500 dark:text-gray-400">
                                {b.batch_number}: {b.quantity} {b.expiry_date ? `· ${b.expiry_date}` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setStockFor(null)} className="btn btn-outline btn-md flex-1">إغلاق</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
