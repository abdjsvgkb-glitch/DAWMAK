import { useState, useEffect } from 'react'

export default function DrugStoreSettings({ user }) {
  const [name, setName] = useState(user?.store_name || localStorage.getItem('dawmak_store_name') || '')
  const [address, setAddress] = useState(localStorage.getItem('dawmak_store_address') || '')
  const [phone, setPhone] = useState(localStorage.getItem('dawmak_store_phone') || '')
  const [email, setEmail] = useState(user?.email || '')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (saved) {
      const t = setTimeout(() => setSaved(false), 2500)
      return () => clearTimeout(t)
    }
  }, [saved])

  const save = () => {
    localStorage.setItem('dawmak_store_name', name)
    localStorage.setItem('dawmak_store_address', address)
    localStorage.setItem('dawmak_store_phone', phone)
    setSaved(true)
  }

  const fields = [
    { label: 'اسم المخزن', value: name, set: setName, ph: 'مثال: مذخر السلام للأدوية', dir: 'rtl' },
    { label: 'العنوان', value: address, set: setAddress, ph: 'مثال: شارع الجمهورية - بغداد', dir: 'rtl' },
    { label: 'رقم الهاتف', value: phone, set: setPhone, ph: 'مثال: 07701234567', dir: 'ltr' },
    { label: 'البريد الإلكتروني', value: email, set: setEmail, ph: 'example@email.com', dir: 'ltr' },
  ]

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white mb-1">الإعدادات</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">تفاصيل حساب ونشاط المخزن</p>
      </div>

      <div className="card card-pad space-y-5">
        <div>
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-1">بيانات المخزن</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">تُحفظ محلياً على هذا الجهاز</p>
        </div>

        {fields.map((f) => (
          <div key={f.label}>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{f.label}</label>
            <input
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
              dir={f.dir}
              className="input"
              placeholder={f.ph}
            />
          </div>
        ))}

        <div className="flex items-center justify-end gap-3 pt-1">
          {saved && (
            <span className="badge badge-success !py-1.5 !px-3">تم الحفظ ✓</span>
          )}
          <button onClick={save} className="btn-primary btn-lg">حفظ التغييرات</button>
        </div>
      </div>
    </div>
  )
}
