import { useState, useEffect } from 'react'
import axios from '../axios.js'

const roleLabels = {
  supplier: 'مجهز',
  cashier: 'كاشير مبيعات',
  worker: 'عامل',
  captain: 'مندوب',
}

function PharmacyStaff() {
  const [staff, setStaff] = useState([])
  const [formData, setFormData] = useState({ name: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetchStaff()
  }, [])

  const fetchStaff = async () => {
    try {
      const res = await axios.get('/admin/users')
      setStaff(res.data)
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل الكاشير')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setMessage(null)
    try {
      const res = await axios.post('/admin/users', { ...formData, role: 'cashier' })
      setMessage(`تم إنشاء حساب كاشير ${res.data.name} بنجاح.`)
      setFormData({ name: '', email: '', password: '' })
      fetchStaff()
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.errors?.email?.[0] || 'تعذر إنشاء الحساب')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      const res = await axios.delete(`/admin/users/${deleteTarget.id}`)
      setMessage(res.data.message)
      setDeleteTarget(null)
      fetchStaff()
    } catch (err) {
      setError(err.response?.data?.message || 'فشل الحذف')
    } finally {
      setDeleting(false)
    }
  }

  const copyCredentials = (staff) => {
    const text = `الاسم: ${staff.name}\nالبريد: ${staff.email}`
    navigator.clipboard?.writeText(text).catch(() => {})
    setMessage(`تم نسخ بيانات حساب ${staff.name}.`)
  }

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-gray-900 dark:text-white">إدارة الكاشير</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">أضف حسابات الكاشير وأدر بياناتهم وصلاحياتهم</p>
        </div>
        <span className="badge-info hidden sm:inline-flex">{staff.length} موظف</span>
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-bold flex items-center justify-between shadow-soft">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-emerald-500 hover:text-emerald-700 font-black text-lg leading-none">&times;</button>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 font-bold flex items-center justify-between shadow-soft">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-black text-lg leading-none">&times;</button>
        </div>
      )}

      <div className="card card-pad">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-accent-50 dark:bg-accent-900/30 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5 text-accent-600 dark:text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
          </div>
          <div>
            <h2 className="text-lg font-black text-gray-800 dark:text-white">إضافة حساب كاشير</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">أنشئ حساب موظف جديد بصلاحية كاشير</p>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">الاسم</label>
            <input type="text" required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="input" placeholder="اسم الموظف" />
          </div>
          <div>
            <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">البريد الإلكتروني</label>
            <input type="email" required value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="input" placeholder="name@example.com" />
          </div>
          <div>
            <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">كلمة المرور</label>
            <input type="text" required value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} placeholder="8 أحرف على الأقل" className="input" />
          </div>
          <div className="md:col-span-3 flex justify-end">
            <button type="submit" disabled={loading} className="btn-primary btn-md">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
              {loading ? 'جاري الحفظ...' : 'إضافة الكاشير'}
            </button>
          </div>
        </form>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 md:px-5 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-black text-gray-800 dark:text-white">الكاشير</h2>
            <span className="badge-neutral">{staff.length}</span>
          </div>
        </div>
        <div className="table-wrap border-0 rounded-none">
          {staff.length > 0 ? (
            <table className="table">
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>البريد</th>
                  <th>الدور</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {staff.map(user => (
                  <tr key={user.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-accent-100 dark:bg-accent-900/40 text-accent-700 dark:text-accent-300 flex items-center justify-center text-sm font-black shrink-0">
                          {user.name?.charAt(0) || '؟'}
                        </div>
                        <span className="font-bold text-gray-800 dark:text-gray-100">{user.name}</span>
                      </div>
                    </td>
                    <td className="text-gray-500 dark:text-gray-400" dir="ltr">{user.email}</td>
                    <td>
                      <span className="badge-info">{roleLabels[user.role] || user.role}</span>
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <label className="flex items-center gap-1 text-xs">
                          <input type="checkbox" checked={(user.permissions || []).includes('add_stock')}
                            onChange={async (e) => {
                              const permissions = e.target.checked ? ['add_stock'] : []
                              await axios.put(`/admin/users/${user.id}/permissions`, { permissions })
                              setStaff((list) => list.map((u) => (u.id === user.id ? { ...u, permissions } : u)))
                            }} />
                          إدخال بضاعة
                        </label>
                        <button onClick={() => copyCredentials(user)} className="btn-outline btn-sm">نسخ البيانات</button>
                        <button onClick={() => setDeleteTarget(user)} className="btn-danger btn-sm">حذف</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
              <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-700/50 flex items-center justify-center mb-4">
                <svg className="w-8 h-8 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </div>
              <p className="text-gray-500 dark:text-gray-400 font-bold">لا يوجد موظفون بعد</p>
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">أضف أول حساب كاشير من النموذج أعلاه</p>
            </div>
          )}
        </div>
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setDeleteTarget(null)}>
          <div className="card w-full max-w-sm shadow-elevated p-6" onClick={e => e.stopPropagation()}>
            <div className="text-center">
              <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </div>
              <h3 className="text-lg font-black text-gray-900 dark:text-white mb-2">تأكيد الحذف</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">هل تريد حذف حساب «{deleteTarget.name}»؟</p>
              <div className="flex gap-3">
                <button onClick={() => setDeleteTarget(null)} className="btn-outline btn-md flex-1">إلغاء</button>
                <button onClick={handleDelete} disabled={deleting} className="btn-danger btn-md flex-1">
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

export default PharmacyStaff
