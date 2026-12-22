import { useState, useEffect } from 'react'
import axios from '../axios.js'

const FIELD = 'input'

export default function PharmacySettings() {
  // localStorage is only a cache (other screens read it for invoice headers);
  // the server is the source of truth.
  const [name, setName] = useState(localStorage.getItem('pharmacy_name') || '')
  const [address, setAddress] = useState(localStorage.getItem('pharmacy_address') || '')
  const [phone, setPhone] = useState(localStorage.getItem('pharmacy_phone') || '')
  const [profitMarkup, setProfitMarkup] = useState(localStorage.getItem('pharmacy_profit_markup') || '20')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    axios.get('/user/profile').then((r) => {
      const u = r.data?.user
      if (!alive || !u) return
      if (u.store_name != null) setName(u.store_name)
      if (u.business_address != null) setAddress(u.business_address)
      if (u.phone != null) setPhone(u.phone)
      if (u.default_profit_markup != null) setProfitMarkup(String(u.default_profit_markup))
    }).catch(() => {
      if (alive) setError('تعذر تحميل بيانات الصيدلية. تحقق من الاتصال ثم أعد تحميل الصفحة.')
    }).finally(() => {
      if (alive) setLoading(false)
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (saved) {
      const t = setTimeout(() => setSaved(false), 2000)
      return () => clearTimeout(t)
    }
  }, [saved])

  const save = async () => {
    setError('')
    if (phone.trim() && !/^07[0-9]{9}$/.test(phone.trim())) {
      setError('أدخل رقم هاتف عراقي صحيح يبدأ بـ 07 (11 رقماً).')
      return
    }
    const markup = Number(profitMarkup)
    if (!Number.isFinite(markup) || markup < 0 || markup > 500) {
      setError('نسبة الزيادة على سعر الشراء لازم تكون بين 0 و500%.')
      return
    }
    setSaving(true)
    try {
      await axios.put('/user/update-store', {
        store_name: name.trim() || null,
        business_address: address.trim() || null,
        phone: phone.trim() || null,
        default_profit_markup: markup,
      })
      localStorage.setItem('pharmacy_name', name)
      localStorage.setItem('pharmacy_address', address)
      localStorage.setItem('pharmacy_phone', phone)
      localStorage.setItem('pharmacy_profit_markup', String(markup))
      setSaved(true)
    } catch (err) {
      setError(err.response?.data?.errors?.phone?.[0] || err.response?.data?.message || 'تعذر حفظ الإعدادات.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <header>
        <h1 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">إعدادات الصيدلية</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">البيانات الأساسية التي تظهر في حسابك وفواتيرك.</p>
      </header>

      <section className="card p-4 sm:p-6 space-y-5" aria-busy={loading || saving}>
        {loading ? (
          <p role="status" className="text-sm text-gray-500 dark:text-gray-400">جارٍ تحميل بيانات الصيدلية…</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pharmacy-name" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">اسم الصيدلية</label>
              <input id="pharmacy-name" value={name} onChange={(e) => setName(e.target.value)} className={FIELD} autoComplete="organization" placeholder="مثال: صيدلية السلام" />
            </div>
            <div>
              <label htmlFor="pharmacy-phone" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">رقم الهاتف</label>
              <input id="pharmacy-phone" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" autoComplete="tel" className={FIELD} placeholder="07701234567" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pharmacy-address" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">العنوان</label>
              <input id="pharmacy-address" value={address} onChange={(e) => setAddress(e.target.value)} className={FIELD} autoComplete="street-address" placeholder="المنطقة والشارع والمدينة" />
            </div>
            <div className="sm:col-span-2 border-t border-gray-100 dark:border-gray-700 pt-4">
              <h2 className="font-bold text-gray-900 dark:text-white">اقتراح سعر البيع</h2>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">نسبة زيادة على سعر الشراء تُستخدم لاقتراح سعر البيع عند إضافة منتج. يبقى السعر قابلاً للتعديل قبل البيع.</p>
              <label htmlFor="pharmacy-profit-markup" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mt-3 mb-1.5">نسبة الزيادة الافتراضية (%)</label>
              <input id="pharmacy-profit-markup" type="number" min="0" max="500" step="1" value={profitMarkup} onChange={(e) => setProfitMarkup(e.target.value)} className="input sm:max-w-xs" inputMode="decimal" />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">مثال: 20% تعني أن تكلفة 1,000 د.ع تقترح سعر بيع 1,200 د.ع. هذا اقتراح سعر، وليس ربحاً مضموناً بعد المصاريف.</p>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-300">{error}</p>}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 dark:border-gray-700 pt-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">بيانات الصيدلية ونسبة الزيادة تُحفظ بحسابك، وتظهر على أجهزتك بعد تسجيل الدخول.</p>
          <div className="flex items-center gap-3">
            {saved && <span role="status" className="badge badge-success !py-1.5 !px-3">تم الحفظ</span>}
            <button onClick={save} disabled={saving || loading} className="btn-primary btn-lg w-full sm:w-auto">{saving ? 'جارٍ الحفظ…' : 'حفظ البيانات'}</button>
          </div>
        </div>
      </section>
    </div>
  )
}
