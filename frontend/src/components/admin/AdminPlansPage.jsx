import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'
import { Modal, ConfirmModal, TableSkeleton, ErrorState, EmptyState } from './AdminUi'

const EMPTY = {
  name: '', slug: '', description: '', monthly_price: '', yearly_price: '', drug_store_monthly_price: '', drug_store_yearly_price: '', duration_days: 30,
  max_products: '', max_users: '', max_branches: '', max_warehouses: '', is_trial: false, is_active: true,
}

export default function AdminPlansPage({ capabilities }) {
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deactivateTarget, setDeactivateTarget] = useState(null)
  const toast = useToast()
  const canManage = capabilities?.manage_plans

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/plans')
      setPlans(data)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل الباقات')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const openCreate = () => { setForm({ ...EMPTY }); setEditing(false) }
  const openEdit = (p) => {
    setForm({
      name: p.name, slug: p.slug || '', description: p.description || '',
      monthly_price: p.monthly_price ?? p.price ?? '', yearly_price: p.yearly_price ?? '',
      drug_store_monthly_price: p.drug_store_monthly_price ?? '', drug_store_yearly_price: p.drug_store_yearly_price ?? '',
      duration_days: p.duration_days ?? 30, max_products: p.max_products ?? '',
      max_users: p.max_users ?? '', max_branches: p.max_branches ?? '', max_warehouses: p.max_warehouses ?? '',
      is_trial: !!p.is_trial, is_active: !!p.is_active,
    })
    setEditing(p.id)
  }

  const save = async () => {
    if (!form.name) { toast.error('اسم الباقة مطلوب'); return }
    setSaving(true)
    const payload = {
      ...form,
      monthly_price: form.monthly_price === '' ? null : Number(form.monthly_price),
      yearly_price: form.yearly_price === '' ? null : Number(form.yearly_price),
      drug_store_monthly_price: form.drug_store_monthly_price === '' ? null : Number(form.drug_store_monthly_price),
      drug_store_yearly_price: form.drug_store_yearly_price === '' ? null : Number(form.drug_store_yearly_price),
      duration_days: Number(form.duration_days) || 30,
      max_products: form.max_products === '' ? null : Number(form.max_products),
      max_users: form.max_users === '' ? null : Number(form.max_users),
      max_branches: form.max_branches === '' ? null : Number(form.max_branches),
      max_warehouses: form.max_warehouses === '' ? null : Number(form.max_warehouses),
    }
    try {
      if (editing) {
        const { data } = await api.put(`/admin/manage/plans/${editing}`, payload)
        toast.success(data.message)
      } else {
        const { data } = await api.post('/admin/manage/plans', payload)
        toast.success(data.message)
      }
      setForm(null)
      load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر حفظ الباقة')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (p) => {
    if (p.is_active) {
      setDeactivateTarget(p)
      return
    }
    setSaving(true)
    try {
      const { data } = await api.post(`/admin/manage/plans/${p.id}/activate`)
      toast.success(data.message)
      load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تفعيل الباقة')
    } finally { setSaving(false) }
  }

  const doDeactivate = async () => {
    setSaving(true)
    try {
      const { data } = await api.post(`/admin/manage/plans/${deactivateTarget.id}/deactivate`)
      toast.success(data.message)
      setDeactivateTarget(null)
      load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر إيقاف الباقة')
    } finally { setSaving(false) }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">الباقات</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">إدارة خطط الاشتراك والحدود</p>
        </div>
        {canManage && (
          <button onClick={openCreate} className="btn-primary btn-md">
            <svg className="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
            باقة جديدة
          </button>
        )}
      </div>

      {loading ? (
        <div className="card card-pad"><TableSkeleton rows={3} cols={4} /></div>
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : plans.length === 0 ? (
        <div className="card card-pad"><EmptyState title="لا توجد باقات" /></div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {plans.map((p) => (
            <div key={p.id} className={`card card-pad flex flex-col ${!p.is_active ? 'opacity-60' : ''}`}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-gray-900 dark:text-white text-lg">{p.name}</h3>
                  {p.is_trial && <span className="badge-info">تجريبي</span>}
                </div>
                <span className={p.is_active ? 'badge-success' : 'badge-danger'}>{p.is_active ? 'مفعّل' : 'موقوف'}</span>
              </div>
              {p.description && <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">{p.description}</p>}
              <p className="text-2xl font-black text-accent-600 dark:text-accent-400 mb-3">
                ${p.monthly_price ?? p.price ?? 0}<span className="text-xs font-medium text-gray-400"> / شهريًا</span>
              </p>
              {p.drug_store_monthly_price != null && (
                <p className="text-sm font-semibold text-accent-500 dark:text-accent-300 mb-3">
                  المذخر: ${p.drug_store_monthly_price}<span className="text-xs font-medium text-gray-400"> / شهريًا</span>
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 text-sm mb-4">
                <LimitTile label="المنتجات" value={p.max_products ?? '∞'} />
                <LimitTile label="المستخدمون" value={p.max_users ?? '∞'} />
                <LimitTile label="الفروع" value={p.max_branches ?? '∞'} />
                <LimitTile label="المتاجر" value={p.max_warehouses ?? '∞'} />
              </div>
              {p.features?.length > 0 && (
                <ul className="space-y-1 mb-4 text-sm">
                  {p.features.map((f, i) => (
                    <li key={i} className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
                      <svg className="w-4 h-4 text-success-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                      {f}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto flex gap-2">
                <span className="text-xs text-gray-400">{p.subscribers} مشترك</span>
                {canManage && (
                  <div className="flex-1 flex justify-end gap-2">
                    <button onClick={() => openEdit(p)} className="btn-outline btn-sm">تعديل</button>
                    <button onClick={() => toggleActive(p)} className={p.is_active ? 'btn-danger btn-sm' : 'btn-success btn-sm'}>
                      {p.is_active ? 'إيقاف' : 'تفعيل'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={editing ? 'تعديل الباقة' : 'باقة جديدة'}
        footer={<>
          <button onClick={() => setForm(null)} className="btn-outline btn-md">إلغاء</button>
          <button onClick={save} disabled={saving} className="btn-primary btn-md">{saving ? 'جارٍ الحفظ...' : 'حفظ'}</button>
        </>}
      >
        {form && (
          <div className="space-y-3">
            <Field label="اسم الباقة"><input value={form.name} onChange={set('name')} className="input w-full" /></Field>
            <Field label="الوصف"><textarea value={form.description} onChange={set('description')} className="input w-full min-h-16" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="السعر الشهري ($)"><input type="number" value={form.monthly_price} onChange={set('monthly_price')} className="input w-full" /></Field>
              <Field label="السعر السنوي ($)"><input type="number" value={form.yearly_price} onChange={set('yearly_price')} className="input w-full" /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="سعر المذخر شهريًا ($)"><input type="number" value={form.drug_store_monthly_price} onChange={set('drug_store_monthly_price')} className="input w-full" /></Field>
              <Field label="سعر المذخر سنويًا ($)"><input type="number" value={form.drug_store_yearly_price} onChange={set('drug_store_yearly_price')} className="input w-full" /></Field>
            </div>
            <Field label="مدة الاشتراك (أيام)"><input type="number" min="1" value={form.duration_days} onChange={set('duration_days')} className="input w-full" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="حد المنتجات"><input type="number" min="0" value={form.max_products} onChange={set('max_products')} className="input w-full" /></Field>
              <Field label="حد المستخدمين"><input type="number" min="0" value={form.max_users} onChange={set('max_users')} className="input w-full" /></Field>
              <Field label="حد الفروع"><input type="number" min="0" value={form.max_branches} onChange={set('max_branches')} className="input w-full" /></Field>
              <Field label="حد المتاجر"><input type="number" min="0" value={form.max_warehouses} onChange={set('max_warehouses')} className="input w-full" /></Field>
            </div>
            <div className="flex gap-6 mt-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_trial} onChange={set('is_trial')} className="accent-accent-600" /> باقة تجريبية</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_active} onChange={set('is_active')} className="accent-accent-600" /> مفعّلة</label>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={!!deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={doDeactivate}
        title="إيقاف الباقة"
        message={deactivateTarget?.subscribers > 0
          ? `هذه الباقة لدى ${deactivateTarget?.subscribers} مشترك. سيتم إيقافها والاحتفاظ بمشتركيها الحاليين. متابعة؟`
          : 'هل أنت متأكد من إيقاف هذه الباقة؟'}
        danger
        confirmLabel="إيقاف"
        loading={saving}
      />
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">{label}</label>
      {children}
    </div>
  )
}

function LimitTile({ label, value }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
      <p className="text-[11px] text-gray-400">{label}</p>
      <p className="font-bold text-gray-800 dark:text-gray-100">{value}</p>
    </div>
  )
}
