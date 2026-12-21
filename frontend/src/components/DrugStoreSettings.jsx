import { useState, useEffect } from 'react'
import axios from '../axios.js'

export default function DrugStoreSettings({ user }) {
  const [name, setName] = useState(user?.store_name || localStorage.getItem('dawmak_store_name') || '')
  const [address, setAddress] = useState(localStorage.getItem('dawmak_store_address') || '')
  const [phone, setPhone] = useState(localStorage.getItem('dawmak_store_phone') || '')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Server is the source of truth; localStorage is only a cache for other screens.
  useEffect(() => {
    let alive = true
    axios.get('/user/profile').then((r) => {
      const u = r.data?.user
      if (!alive || !u) return
      if (u.store_name != null) setName(u.store_name)
      if (u.business_address != null) setAddress(u.business_address)
      if (u.phone != null) setPhone(u.phone)
    }).catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (saved) {
      const t = setTimeout(() => setSaved(false), 2500)
      return () => clearTimeout(t)
    }
  }, [saved])

  const save = async () => {
    setError('')
    if (phone.trim() && !/^07[0-9]{9}$/.test(phone.trim())) {
      setError('أدخل رقم هاتف عراقي صحيح يبدأ بـ 07 (11 رقماً).')
      return
    }
    setSaving(true)
    try {
      await axios.put('/user/update-store', {
        store_name: name.trim() || null,
        business_address: address.trim() || null,
        phone: phone.trim() || null,
      })
      localStorage.setItem('dawmak_store_name', name)
      localStorage.setItem('dawmak_store_address', address)
      localStorage.setItem('dawmak_store_phone', phone)
      setSaved(true)
    } catch (err) {
      setError(err.response?.data?.errors?.phone?.[0] || err.response?.data?.message || 'تعذر حفظ الإعدادات.')
    } finally {
      setSaving(false)
    }
  }

  const fields = [
    { id: 'store-name', label: 'اسم المذخر', value: name, set: setName, ph: 'مثال: مذخر السلام للأدوية', dir: 'rtl', autoComplete: 'organization' },
    { id: 'store-phone', label: 'رقم الهاتف', value: phone, set: setPhone, ph: '07701234567', dir: 'ltr', autoComplete: 'tel', inputMode: 'tel' },
    { id: 'store-address', label: 'العنوان', value: address, set: setAddress, ph: 'المنطقة والشارع والمدينة', dir: 'rtl', autoComplete: 'street-address' },
  ]

  return (
    <div className="max-w-4xl mx-auto space-y-5 sm:space-y-6">
      <header className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-400/15 text-indigo-700 dark:text-indigo-200 flex items-center justify-center shrink-0">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l8-4v18m6 0V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01M14 9v.01M14 12v.01M14 15v.01M14 18v.01M17 14v.01M17 17v.01" />
          </svg>
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">ملف المذخر</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">البيانات التي تظهر في حسابك وفواتيرك</p>
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_280px] gap-4 sm:gap-5 items-start">
        <section className="card p-4 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-gray-900 dark:text-white">معلومات النشاط</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">عدّل البيانات الأساسية فقط، ثم احفظها.</p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {fields.map((f) => (
              <div key={f.id} className={f.id === 'store-address' ? 'sm:col-span-2' : ''}>
                <label htmlFor={f.id} className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{f.label}</label>
                <input
                  id={f.id}
                  value={f.value}
                  onChange={(e) => f.set(e.target.value)}
                  dir={f.dir}
                  inputMode={f.inputMode}
                  autoComplete={f.autoComplete}
                  className="input"
                  placeholder={f.ph}
                />
              </div>
            ))}
          </div>

          {error && <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-300">{error}</p>}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 dark:border-gray-800 pt-4">
            <p className="text-xs text-gray-500 dark:text-gray-400">التغييرات تنحفظ بحسابك على السيرفر.</p>
            <div className="flex items-center gap-3">
              {saved && <span role="status" className="badge badge-success !py-1.5 !px-3">تم الحفظ</span>}
              <button onClick={save} disabled={saving} className="btn-primary btn-lg w-full sm:w-auto">{saving ? 'جارٍ الحفظ…' : 'حفظ البيانات'}</button>
            </div>
          </div>
        </section>

        <aside className="card p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-gray-900 dark:text-white">الحساب</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">معلومات تسجيل الدخول للعرض</p>
          </div>
          <div className="rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-100 dark:border-gray-700 p-3">
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-1">البريد الإلكتروني</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 break-all" dir="ltr">{user?.email || '—'}</p>
          </div>
          <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-400/10 border border-indigo-100 dark:border-indigo-300/15 p-3">
            <p className="text-xs leading-6 text-indigo-900 dark:text-indigo-100">إذا تحتاج تغيير البريد أو كلمة المرور، استخدم الدعم حتى ما تتأثر صلاحية الدخول.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
