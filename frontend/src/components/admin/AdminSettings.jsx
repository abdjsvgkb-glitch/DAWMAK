import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'
import { Skeleton, ErrorState } from './AdminUi'

export default function AdminSettings({ capabilities }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({})
  const toast = useToast()
  const canManage = capabilities?.manage_settings

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/settings')
      setForm({
        platform_name: data.platform_name || '',
        support_email: data.support_email || '',
        support_phone: data.support_phone || '',
        currency: data.currency || 'USD',
        require_subscription: data.require_subscription === '1' || data.require_subscription === true,
        registration_open: data.registration_open === '1' || data.registration_open === true,
      })
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل الإعدادات')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const save = async () => {
    setSaving(true)
    try {
      const { data } = await api.post('/admin/settings', form)
      toast.success(data.message || 'تم حفظ الإعدادات')
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر حفظ الإعدادات')
    } finally { setSaving(false) }
  }

  if (loading || error) {
    return error ? <ErrorState message={error} onRetry={load} /> : <div className="space-y-4"><Skeleton className="h-20" /><Skeleton className="h-40" /></div>
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">إعدادات المنصة</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">إعدادات عامة للمنصة</p>
      </div>

      <div className="card card-pad space-y-4 max-w-2xl">
        <Field label="اسم المنصة">
          <input value={form.platform_name} onChange={set('platform_name')} className="input w-full" />
        </Field>
        <Field label="بريد الدعم">
          <input value={form.support_email} onChange={set('support_email')} className="input w-full" dir="ltr" />
        </Field>
        <Field label="هاتف الدعم">
          <input value={form.support_phone} onChange={set('support_phone')} className="input w-full" />
        </Field>
        <Field label="العملة">
          <input value={form.currency} onChange={set('currency')} className="input w-full" />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Toggle label="إلزام الاشتراك" checked={form.require_subscription} onChange={set('require_subscription')} />
          <Toggle label="فتح التسجيل" checked={form.registration_open} onChange={set('registration_open')} />
        </div>
        {canManage && (
          <div className="flex justify-end pt-2">
            <button onClick={save} disabled={saving} className="btn-primary btn-md">{saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}</button>
          </div>
        )}
      </div>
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

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
      <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">{label}</span>
      <button type="button" onClick={() => onChange({ target: { type: 'checkbox', checked: !checked } })} className={`w-11 h-6 rounded-full transition-colors relative ${checked ? 'bg-accent-600' : 'bg-gray-300 dark:bg-gray-600'}`}>
        <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${checked ? 'right-0.5' : 'right-[22px]'}`} />
      </button>
    </label>
  )
}
