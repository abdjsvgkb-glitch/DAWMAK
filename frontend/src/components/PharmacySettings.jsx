import { useState, useEffect } from 'react'
import axios from '../axios.js'

const FIELD = 'w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-yellow-500 focus:border-transparent'

export default function PharmacySettings() {
  // localStorage is only a cache (other screens read it for invoice headers);
  // the server is the source of truth.
  const [name, setName] = useState(localStorage.getItem('pharmacy_name') || '')
  const [address, setAddress] = useState(localStorage.getItem('pharmacy_address') || '')
  const [phone, setPhone] = useState(localStorage.getItem('pharmacy_phone') || '')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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
    setSaving(true)
    try {
      await axios.put('/user/update-store', {
        store_name: name.trim() || null,
        business_address: address.trim() || null,
        phone: phone.trim() || null,
      })
      localStorage.setItem('pharmacy_name', name)
      localStorage.setItem('pharmacy_address', address)
      localStorage.setItem('pharmacy_phone', phone)
      setSaved(true)
    } catch (err) {
      setError(err.response?.data?.errors?.phone?.[0] || err.response?.data?.message || 'تعذر حفظ الإعدادات.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-6 space-y-6">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">الإعدادات</h2>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">اسم الصيدلية</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className={FIELD} placeholder="مثال: صيدلية السلام" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">العنوان</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className={FIELD} placeholder="مثال: شارع الجمهورية - بغداد" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">رقم الهاتف</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className={FIELD} placeholder="مثال: 07701234567" />
          </div>
        </div>

        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

        <button onClick={save} disabled={saving} className="w-full px-6 py-3 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 font-bold rounded-xl hover:from-yellow-600 hover:to-amber-700 transition-all disabled:opacity-50">
          {saved ? '✓ تم الحفظ' : saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
        </button>
      </div>
    </div>
  )
}
