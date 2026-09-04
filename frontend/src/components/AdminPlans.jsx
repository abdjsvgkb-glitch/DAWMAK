import { useState, useEffect } from 'react'
import axios from '../axios.js'

const defaultPlanForm = {
  name: '',
  description: '',
  price: '',
  duration_days: 30,
  max_products: '',
  features: { reports: false, basic: true, ai: false, priority: false, custom: false },
  is_trial: false,
  is_active: true,
}

const featureLabels = {
  basic: 'المميزات الأساسية',
  reports: 'التقارير',
  ai: 'المساعد الذكي',
  priority: 'الأولوية',
  custom: 'مخصص',
}

function AdminPlans() {
  const [plans, setPlans] = useState([])
  const [codes, setCodes] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('plans')

  const [genForm, setGenForm] = useState({ plan_id: '', count: 10, duration_days: 30 })
  const [codesUsedFilter, setCodesUsedFilter] = useState('')

  const [planModal, setPlanModal] = useState(null)
  const [planForm, setPlanForm] = useState({ ...defaultPlanForm })
  const [planSaving, setPlanSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteType, setDeleteType] = useState('')
  const [deleting, setDeleting] = useState(false)

  const [copiedId, setCopiedId] = useState(null)

  useEffect(() => {
    Promise.all([fetchPlans(), fetchCodes()]).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (tab === 'codes') fetchCodes()
  }, [tab, codesUsedFilter])

  const fetchPlans = async () => {
    try {
      const res = await axios.get('/subscription/plans')
      setPlans(res.data)
    } catch (err) {}
  }

  const fetchCodes = async () => {
    try {
      const params = {}
      if (codesUsedFilter === 'used') params.used = '1'
      if (codesUsedFilter === 'unused') params.used = '0'
      const res = await axios.get('/admin/control/activation-codes', { params })
      setCodes(res.data.data || [])
    } catch (err) {}
  }

  const handleGenerate = async (e) => {
    e.preventDefault()
    try {
      const res = await axios.post('/admin/control/activation-codes', genForm)
      setMessage(res.data.message)
      setError(null)
      setGenForm({ plan_id: '', count: 10, duration_days: 30 })
      fetchCodes()
    } catch (err) {
      setError(err.response?.data?.message || 'فشل توليد الأكواد')
    }
  }

  const openCreatePlan = () => {
    setPlanForm({ ...defaultPlanForm })
    setPlanModal('create')
  }

  const openEditPlan = (plan) => {
    setPlanForm({
      name: plan.name,
      description: plan.description || '',
      price: plan.price,
      duration_days: plan.duration_days,
      max_products: plan.max_products || '',
      features: { ...defaultPlanForm.features, ...(plan.features || {}) },
      is_trial: plan.is_trial,
      is_active: plan.is_active,
    })
    setPlanModal(plan)
  }

  const handleSavePlan = async (e) => {
    e.preventDefault()
    setPlanSaving(true)
    try {
      const payload = {
        ...planForm,
        price: parseFloat(planForm.price),
        duration_days: parseInt(planForm.duration_days),
        max_products: planForm.max_products ? parseInt(planForm.max_products) : null,
      }
      if (planModal === 'create') {
        const res = await axios.post('/admin/plans', payload)
        setMessage(res.data.message)
      } else {
        const res = await axios.put(`/admin/plans/${planModal.id}`, payload)
        setMessage(res.data.message)
      }
      setPlanModal(null)
      fetchPlans()
    } catch (err) {
      setError(err.response?.data?.message || 'فشل حفظ الباقة')
    } finally {
      setPlanSaving(false)
    }
  }

  const confirmDelete = (type, target) => {
    setDeleteType(type)
    setDeleteTarget(target)
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      if (deleteType === 'plan') {
        const res = await axios.delete(`/admin/plans/${deleteTarget.id}`)
        setMessage(res.data.message)
        fetchPlans()
      } else {
        const res = await axios.delete(`/admin/control/activation-codes/${deleteTarget.id}`)
        setMessage(res.data.message)
        fetchCodes()
      }
    } catch (err) {
      setError(err.response?.data?.message || 'فشل الحذف')
    } finally {
      setDeleting(false)
      setDeleteTarget(null)
      setDeleteType('')
    }
  }

  const copyCode = async (code, id) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = code
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    }
  }

  const toggleFeature = (key) => {
    setPlanForm(prev => ({
      ...prev,
      features: { ...prev.features, [key]: !prev.features[key] },
    }))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-black text-gray-900 dark:text-white">الباقات والأكواد</h1>
        {tab === 'plans' && (
          <button onClick={openCreatePlan} className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 rounded-xl font-bold text-sm hover:shadow-lg transition-all">
            + باقة جديدة
          </button>
        )}
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-bold flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-emerald-500 hover:text-emerald-700 font-black text-lg leading-none">&times;</button>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 font-bold flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-black text-lg leading-none">&times;</button>
        </div>
      )}

      <div className="flex gap-2">
        {[
          { key: 'plans', label: 'الباقات' },
          { key: 'codes', label: 'الأكواد' },
        ].map(item => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${tab === item.key ? 'bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 shadow-md' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'plans' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {plans.map(plan => (
            <div key={plan.id} className={`rounded-2xl p-6 border-2 ${plan.is_trial ? 'border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800' : 'border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-800'} shadow-sm flex flex-col`}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-lg font-black text-gray-900 dark:text-white">{plan.name}</h3>
                <div className="flex items-center gap-1">
                  {plan.is_trial && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-gray-200 dark:bg-gray-600 text-gray-600 dark:text-gray-300">تجريبي</span>}
                  {!plan.is_active && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-600">معطّل</span>}
                </div>
              </div>
              <p className="text-gray-500 dark:text-gray-400 text-sm mb-4">{plan.description}</p>
              <p className="text-3xl font-black text-amber-600 mb-4">
                {plan.price === 0 ? 'مجاني' : `$${plan.price}`}
                <span className="text-sm text-gray-400 font-bold"> / شهر</span>
              </p>
              <div className="space-y-1 text-sm text-gray-700 dark:text-gray-300 mb-4 flex-1">
                <p>• المدة: {plan.duration_days} يوم</p>
                <p>• المنتجات: {plan.max_products ? plan.max_products : 'غير محدود'}</p>
                {plan.features && Object.entries(plan.features).filter(([,v]) => v).map(([k]) => (
                  <p key={k} className="text-green-600 dark:text-green-400">✓ {featureLabels[k] || k}</p>
                ))}
              </div>
              <div className="flex gap-2 mt-auto pt-3 border-t border-gray-100 dark:border-gray-700">
                <button onClick={() => openEditPlan(plan)} className="flex-1 px-3 py-2 bg-blue-50 text-blue-600 rounded-xl text-xs font-bold hover:bg-blue-100 transition-all">تعديل</button>
                <button onClick={() => confirmDelete('plan', plan)} className="px-3 py-2 bg-red-50 text-red-600 rounded-xl text-xs font-bold hover:bg-red-100 transition-all">حذف</button>
              </div>
            </div>
          ))}
          {plans.length === 0 && <p className="col-span-full text-center text-gray-400 py-12 font-bold">لا توجد باقات</p>}
        </div>
      )}

      {tab === 'codes' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-6">
            <h3 className="text-lg font-black text-gray-900 dark:text-white mb-4">توليد أكواد تفعيل</h3>
            <form onSubmit={handleGenerate} className="flex gap-3 flex-wrap items-end">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">الباقة</label>
                <select value={genForm.plan_id} onChange={e => setGenForm({ ...genForm, plan_id: e.target.value })} required className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500">
                  <option value="">اختار الباقة</option>
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name} - ${p.price}</option>)}
                </select>
              </div>
              <div className="w-28">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">العدد</label>
                <input type="number" min="1" max="500" value={genForm.count} onChange={e => setGenForm({ ...genForm, count: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none" />
              </div>
              <div className="w-32">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">المدة (يوم)</label>
                <input type="number" min="1" value={genForm.duration_days} onChange={e => setGenForm({ ...genForm, duration_days: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none" />
              </div>
              <button type="submit" className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 rounded-xl font-bold text-sm hover:shadow-lg transition-all">
                توليد
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex gap-2 flex-wrap">
              <span className="text-sm font-bold text-gray-500 dark:text-gray-400 py-2">فلترة:</span>
              {[
                { key: '', label: 'الكل' },
                { key: 'unused', label: 'متاح' },
                { key: 'used', label: 'مستخدم' },
              ].map(f => (
                <button key={f.key} onClick={() => setCodesUsedFilter(f.key)} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${codesUsedFilter === f.key ? 'bg-amber-500 text-gray-900' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">الكود</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">الباقة</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">المدة</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">الحالة</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">المستخدم</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">أنشأه</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">التاريخ</th>
                    <th className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map(c => (
                    <tr key={c.id} className="border-t border-gray-100 dark:border-gray-700">
                      <td className="px-4 py-3 font-mono font-bold text-gray-900 dark:text-white text-xs" dir="ltr">
                        <div className="flex items-center gap-2">
                          <span>{c.code}</span>
                          <button onClick={() => copyCode(c.code, c.id)} className={`p-1 rounded-lg transition-all ${copiedId === c.id ? 'bg-green-100 text-green-600' : 'bg-gray-100 dark:bg-gray-600 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`} title="نسخ">
                            {copiedId === c.id ? (
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                            ) : (
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{c.plan?.name}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{c.duration_days} يوم</td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${c.used_at ? 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'}`}>
                          {c.used_at ? 'مستخدم' : 'متاح'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300 text-xs">
                        {c.user ? `${c.user.name}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300 text-xs">
                        {c.creator?.name || '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-500 dark:text-gray-400 text-xs">
                        {new Date(c.created_at).toLocaleDateString('ar')}
                      </td>
                      <td className="px-4 py-3">
                        {!c.used_at && (
                          <button onClick={() => confirmDelete('code', c)} className="p-1.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 transition-all" title="حذف">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {codes.length === 0 && <tr><td colSpan="8" className="p-8 text-center text-gray-400 font-bold">لا توجد أكواد</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {planModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setPlanModal(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">{planModal === 'create' ? 'إضافة باقة جديدة' : `تعديل باقة: ${planModal.name}`}</h3>
              <button onClick={() => setPlanModal(null)} className="text-gray-400 hover:text-gray-600 font-black text-xl">&times;</button>
            </div>
            <form onSubmit={handleSavePlan} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">اسم الباقة</label>
                <input type="text" value={planForm.name} onChange={e => setPlanForm({ ...planForm, name: e.target.value })} required className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">الوصف</label>
                <input type="text" value={planForm.description} onChange={e => setPlanForm({ ...planForm, description: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">السعر ($)</label>
                  <input type="number" min="0" step="0.01" value={planForm.price} onChange={e => setPlanForm({ ...planForm, price: e.target.value })} required className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">المدة (يوم)</label>
                  <input type="number" min="1" value={planForm.duration_days} onChange={e => setPlanForm({ ...planForm, duration_days: e.target.value })} required className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">الحد الأقصى للمنتجات (اتركه فارغ = غير محدود)</label>
                <input type="number" min="0" value={planForm.max_products} onChange={e => setPlanForm({ ...planForm, max_products: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">المميزات</label>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(featureLabels).map(([key, label]) => (
                    <button key={key} type="button" onClick={() => toggleFeature(key)} className={`px-3 py-2 rounded-xl text-xs font-bold border-2 transition-all ${planForm.features[key] ? 'border-green-400 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400' : 'border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-400'}`}>
                      {planForm.features[key] ? '✓ ' : ''}{label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={planForm.is_trial} onChange={e => setPlanForm({ ...planForm, is_trial: e.target.checked })} className="w-4 h-4 rounded border-gray-300 text-amber-500 focus:ring-amber-500" />
                  <span className="text-sm font-bold text-gray-700 dark:text-gray-300">باقة تجريبية</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={planForm.is_active} onChange={e => setPlanForm({ ...planForm, is_active: e.target.checked })} className="w-4 h-4 rounded border-gray-300 text-amber-500 focus:ring-amber-500" />
                  <span className="text-sm font-bold text-gray-700 dark:text-gray-300">نشطة</span>
                </label>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setPlanModal(null)} className="px-5 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-xl font-bold text-sm hover:bg-gray-200 transition-all">إلغاء</button>
                <button type="submit" disabled={planSaving} className="flex-1 px-6 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 rounded-xl font-bold text-sm hover:shadow-lg transition-all disabled:opacity-50">
                  {planSaving ? 'جارٍ الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => { setDeleteTarget(null); setDeleteType('') }}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-sm shadow-2xl p-6" onClick={e => e.stopPropagation()}>
            <div className="text-center">
              <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </div>
              <h3 className="text-lg font-black text-gray-900 dark:text-white mb-2">تأكيد الحذف</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                {deleteType === 'plan'
                  ? `هل تريد حذف باقة «${deleteTarget.name}»؟`
                  : `هل تريد حذف الكود «${deleteTarget.code}»؟`
                }
              </p>
              <div className="flex gap-3">
                <button onClick={() => { setDeleteTarget(null); setDeleteType('') }} className="flex-1 px-4 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-xl font-bold text-sm">إلغاء</button>
                <button onClick={handleDelete} disabled={deleting} className="flex-1 px-4 py-2.5 bg-red-500 text-white rounded-xl font-bold text-sm hover:bg-red-600 transition-all disabled:opacity-50">
                  {deleting ? 'جارٍ الحذف...' : 'حذف'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminPlans
