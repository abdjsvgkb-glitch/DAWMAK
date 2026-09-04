import { useState, useEffect } from 'react'
import api from '../axios.js'

const EMPTY_FORM = {
  name: '',
  scientific_name: '',
  barcode: '',
  strength: '',
  dosage_form: '',
  manufacturer: '',
  category: '',
  route: '',
  unit: '',
  reference_price: '',
}

export default function DrugMaster() {
  const [items, setItems] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState([])
  const [message, setMessage] = useState('')
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [dupeCandidates, setDupeCandidates] = useState([])

  const fetchItems = async () => {
    setLoading(true)
    try {
      const params = { per_page: 100 }
      if (search) params.search = search
      if (category) params.category = category
      const res = await api.get('/drug-masters', { params })
      const data = res.data?.data ?? res.data ?? []
      setItems(data)
      setMeta(res.data?.data ? { total: res.data.total } : null)
    } catch { setItems([]) }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchItems() }, [category])

  useEffect(() => {
    if (!items.length) return
    const cats = [...new Set(items.map((i) => i.category).filter(Boolean))]
    setCategories((prev) => (prev.length ? prev : cats))
  }, [items])

  const handleSearch = (e) => { e.preventDefault(); fetchItems() }

  const openAdd = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setDupeCandidates([])
    setModal(true)
    setMessage('')
  }

  const openEdit = (item) => {
    setEditing(item)
    setForm({
      name: item.name || '',
      scientific_name: item.scientific_name || '',
      barcode: item.barcode || '',
      strength: item.strength || '',
      dosage_form: item.dosage_form || '',
      manufacturer: item.manufacturer || '',
      category: item.category || '',
      route: item.route || '',
      unit: item.unit || '',
      reference_price: item.reference_price ?? '',
    })
    setDupeCandidates([])
    setModal(true)
    setMessage('')
  }

  const checkDuplicates = async () => {
    if (!form.name.trim()) return
    try {
      const res = await api.get('/drug-masters/duplicates', { params: { name: form.name } })
      setDupeCandidates(res.data?.candidates || [])
    } catch { setDupeCandidates([]) }
  }

  const save = async () => {
    setSaving(true); setMessage('')
    try {
      if (editing) {
        await api.put(`/drug-masters/${editing.id}`, form)
      } else {
        await api.post('/drug-masters', form)
      }
      setMessage('✅ تم الحفظ.')
      setModal(false)
      fetchItems()
    } catch (err) {
      const msg = err.response?.data?.message
      setMessage(`❌ ${msg || 'فشل الحفظ.'}`)
    } finally { setSaving(false) }
  }

  const toggleActive = async (item) => {
    try {
      await api.patch(`/drug-masters/${item.id}/active`, { is_active: !item.is_active })
      fetchItems()
    } catch { setMessage('❌ فشل التحديث.') }
  }

  const deleteMaster = async (item) => {
    if (!window.confirm(`حذف "${item.name}" من قاعدة الأدوية؟`)) return
    try {
      await api.delete(`/drug-masters/${item.id}`)
      setMessage('✅ تم الحذف.')
      fetchItems()
    } catch { setMessage('❌ فشل الحذف.') }
  }

  const field = (key, label, opts = {}) => (
    <div className={opts.className || ''}>
      <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</label>
      <input
        type={opts.type || 'text'}
        value={form[key] ?? ''}
        onChange={(e) => { setForm({ ...form, [key]: opts.type === 'number' ? e.target.value : e.target.value }); if (key === 'name') setDupeCandidates([]) }}
        placeholder={opts.placeholder || ''}
        className="input"
      />
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center text-accent-600 dark:text-accent-400 text-lg">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">قاعدة الأدوية الرئيسية</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">السجل الموحد للأدوية لإدارة الوحدات والبدائل</p>
          </div>
        </div>
        <button onClick={openAdd} className="btn btn-primary btn-md w-full sm:w-auto">
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
          إضافة دواء
        </button>
      </div>

      {message && (
        <div className={`flex items-center gap-2 p-3 rounded-xl text-sm font-semibold ${
          message.includes('✅')
            ? 'bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 text-success-700 dark:text-success-300'
            : 'bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
        }`}>{message}</div>
      )}

      <div className="card-pad">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2 mb-4">
          <div className="relative flex-1">
            <svg xmlns="http://www.w3.org/2000/svg" className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث بالاسم / الباركود / الشركة..." className="input pl-4 pr-10" />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input sm:w-48">
            <option value="">كل التصنيفات</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="submit" className="btn btn-primary btn-md">بحث</button>
        </form>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-10 h-10 border-4 border-accent-200 dark:border-accent-800 border-t-accent-600 dark:border-t-accent-400 rounded-full animate-spin"></div>
            <span className="text-sm text-gray-500 dark:text-gray-400">جاري التحميل...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
            </div>
            <p className="text-gray-500 dark:text-gray-400 text-sm">لا توجد أدوية مطابقة</p>
            <button onClick={openAdd} className="btn btn-primary btn-sm">أضف دواء جديد</button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-3 text-xs text-gray-500 dark:text-gray-400">
              <span className="font-semibold text-gray-700 dark:text-gray-300">{items.length} دواء</span>
              {meta?.total != null && <><span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span><span>الإجمالي {meta.total}</span></>}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th className="text-right">الاسم</th>
                    <th className="hidden md:table-cell text-right">المادة الفعالة</th>
                    <th className="hidden sm:table-cell text-center">التركيز/الشكل</th>
                    <th className="hidden lg:table-cell text-center">الشركة</th>
                    <th className="hidden lg:table-cell text-center">التصنيف</th>
                    <th className="hidden md:table-cell text-center">الباركود</th>
                    <th className="hidden md:table-cell text-center">المرتبط</th>
                    <th className="text-center">الحالة</th>
                    <th className="text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="font-semibold text-gray-900 dark:text-gray-100 text-sm">{item.name}</div>
                        {item.unit && <div className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">الوحدة: {item.unit}</div>}
                      </td>
                      <td className="hidden md:table-cell text-xs text-gray-600 dark:text-gray-300">{item.scientific_name || '—'}</td>
                      <td className="hidden sm:table-cell text-center text-xs text-gray-500 dark:text-gray-400">
                        {[item.strength, item.dosage_form].filter(Boolean).join(' / ') || '—'}
                      </td>
                      <td className="hidden lg:table-cell text-center text-xs text-gray-500 dark:text-gray-400">{item.manufacturer || '—'}</td>
                      <td className="hidden lg:table-cell text-center text-xs text-gray-500 dark:text-gray-400">{item.category || '—'}</td>
                      <td className="hidden md:table-cell text-center text-xs text-gray-500 dark:text-gray-400 font-mono">{item.barcode || '—'}</td>
                      <td className="hidden md:table-cell text-center text-xs font-semibold text-accent-600 dark:text-accent-400">{item.products_count ?? 0}</td>
                      <td className="text-center">
                        <button onClick={() => toggleActive(item)} className={`badge ${item.is_active ? 'badge-success' : 'badge-danger'}`}>
                          {item.is_active ? 'مفعل' : 'معطل'}
                        </button>
                      </td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button onClick={() => openEdit(item)} className="btn btn-sm bg-accent-100 dark:bg-accent-900/30 text-accent-700 dark:text-accent-300 hover:bg-accent-200">
                            تعديل
                          </button>
                          <button onClick={() => deleteMaster(item)} className="btn btn-sm bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 hover:bg-red-100">
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setModal(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-xl border border-gray-200/80 dark:border-gray-700 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-800 z-10">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">{editing ? 'تعديل دواء' : 'إضافة دواء جديد'}</h3>
              <button onClick={() => setModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">اسم الدواء *</label>
                <div className="flex gap-2">
                  <input value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setDupeCandidates([]) }} placeholder="مثال: Paracetamol 500mg" className="input flex-1" />
                  <button type="button" onClick={checkDuplicates} className="btn btn-outline btn-md whitespace-nowrap">تحقق من التكرار</button>
                </div>
              </div>

              {dupeCandidates.length > 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-xl">
                  <p className="font-bold text-amber-700 dark:text-amber-300 text-sm mb-2">⚠ أدوية مشابهة موجودة:</p>
                  <ul className="text-xs text-gray-700 dark:text-gray-300 space-y-1 max-h-32 overflow-y-auto">
                    {dupeCandidates.map((c) => (
                      <li key={c.id} className="flex items-center justify-between">
                        <span>{c.name}</span>
                        <button onClick={async () => { try { await api.put(`/drug-masters/${c.id}`, form); setMessage('✅ تم دمج البيانات في الدواء الموجود.'); setModal(false); fetchItems() } catch {} }}
                          className="text-accent-600 dark:text-accent-400 font-semibold hover:underline">الدمج هنا</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {field('scientific_name', 'المادة الفعالة')}
                {field('barcode', 'الباركود')}
                {field('strength', 'التركيز / الجرعة')}
                {field('dosage_form', 'الشكل الدوائي', { placeholder: 'قرص، كبسولة، شراب...' })}
                {field('manufacturer', 'الشركة المصنعة')}
                {field('category', 'التصنيف', { placeholder: 'مسكن، مضاد حيوي...' })}
                {field('route', 'طريقة الإعطاء', { placeholder: 'فموي، حقني، موضعي...' })}
                {field('unit', 'الوحدة الأساسية')}
                {field('reference_price', 'السعر المرجعي', { type: 'number' })}
              </div>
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
    </div>
  )
}
