import { useState, useEffect } from 'react'

export default function PharmacySettings() {
  const [name, setName] = useState(localStorage.getItem('pharmacy_name') || '')
  const [address, setAddress] = useState(localStorage.getItem('pharmacy_address') || '')
  const [phone, setPhone] = useState(localStorage.getItem('pharmacy_phone') || '')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (saved) {
      const t = setTimeout(() => setSaved(false), 2000)
      return () => clearTimeout(t)
    }
  }, [saved])

  const save = () => {
    localStorage.setItem('pharmacy_name', name)
    localStorage.setItem('pharmacy_address', address)
    localStorage.setItem('pharmacy_phone', phone)
    setSaved(true)
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-6 space-y-6">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">الإعدادات</h2>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">اسم الصيدلية</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-yellow-500 focus:border-transparent" placeholder="مثال: صيدلية السلام" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">العنوان</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-yellow-500 focus:border-transparent" placeholder="مثال: شارع الجمهورية - بغداد" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">رقم الهاتف</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-yellow-500 focus:border-transparent" placeholder="مثال: 07701234567" />
          </div>
        </div>

        <button onClick={save} className="w-full px-6 py-3 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 font-bold rounded-xl hover:from-yellow-600 hover:to-amber-700 transition-all">
          {saved ? '✓ تم الحفظ' : 'حفظ الإعدادات'}
        </button>
      </div>
    </div>
  )
}
