import { useEffect, useState } from 'react'
import api from '../axios'

const roleLabels = {
  supplier: 'مجهز',
  cashier: 'كاشير مبيعات',
  worker: 'عامل',
  captain: 'مندوب',
  store: 'متجر',
  pharmacy: 'صيدلية',
  drug_store: 'مذخر',
  admin: 'مدير',
}

const AdminUserManagement = () => {
  const [users, setUsers] = useState([])
  const [requests, setRequests] = useState([])
  const [formData, setFormData] = useState({ name: '', email: '', password: '', role: 'supplier' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sendLoading, setSendLoading] = useState(null)
  const [planModal, setPlanModal] = useState(null) // userId to send request to

  useEffect(() => {
    fetchUsers()
    fetchRequests()
  }, [])

  const fetchUsers = async () => {
    try {
      setError('')
      const response = await api.get('/admin/users')
      setUsers(response.data)
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل المستخدمين.')
    }
  }

  const fetchRequests = async () => {
    try {
      const response = await api.get('/admin/upgrade-requests')
      setRequests(response.data)
    } catch (err) {
      // ignore
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      await api.post('/admin/users', formData)
      setFormData({ name: '', email: '', password: '', role: 'supplier' })
      await fetchUsers()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر إنشاء المستخدم.')
    } finally {
      setLoading(false)
    }
  }

  const handleSendRequest = async (userId, plan) => {
    setSendLoading(userId)
    setError('')
    try {
      await api.post('/admin/upgrade-requests', { user_id: userId, plan })
      setPlanModal(null)
      await fetchRequests()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر إرسال الطلب.')
    } finally {
      setSendLoading(null)
    }
  }

  const handleCancelRequest = async (requestId) => {
    setSendLoading(requestId)
    try {
      await api.post(`/admin/upgrade-requests/${requestId}/cancel`)
      await fetchRequests()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر إلغاء الطلب.')
    } finally {
      setSendLoading(null)
    }
  }

  const getPendingRequest = (userId) => {
    return requests.find(r => r.user_id === userId && r.status === 'pending')
  }

  return (
    <div className="space-y-6" dir="rtl">
      <h1 className="text-3xl font-bold text-gray-900">إدارة المستخدمين</h1>
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">{error}</div>}

      <div className="bg-white rounded-2xl shadow-lg p-6">
        <h2 className="text-xl font-bold text-gray-800 mb-4">إضافة حساب جديد</h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="الاسم" value={formData.name} onChange={(name) => setFormData({ ...formData, name })} />
          <Input label="البريد الإلكتروني" type="email" value={formData.email} onChange={(email) => setFormData({ ...formData, email })} />
          <Input label="كلمة المرور" type="password" value={formData.password} onChange={(password) => setFormData({ ...formData, password })} />

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">الدور</label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-accent-500 focus:border-transparent"
            >
              <option value="supplier">مجهز</option>
              <option value="cashier">كاشير مبيعات</option>
              <option value="worker">عامل</option>
              <option value="captain">مندوب</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button type="submit" disabled={loading} className="bg-gradient-to-r from-accent-500 to-accent-600 text-white font-bold py-3 px-8 rounded-xl hover:shadow-lg disabled:opacity-50">
              {loading ? 'جاري الحفظ...' : 'إضافة الحساب'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl shadow-lg p-6">
        <h2 className="text-xl font-bold text-gray-800 mb-4">الحسابات</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="bg-gray-50">
                <th className="px-4 py-3 text-sm font-bold text-gray-600">الاسم</th>
                <th className="px-4 py-3 text-sm font-bold text-gray-600">البريد</th>
                <th className="px-4 py-3 text-sm font-bold text-gray-600">الدور</th>
                <th className="px-4 py-3 text-sm font-bold text-gray-600">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {users.map((user) => {
                const pending = getPendingRequest(user.id)
                return (
                  <tr key={user.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-700">{user.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{user.email}</td>
                    <td className="px-4 py-3 text-sm">
                      <span className={`inline-block px-2 py-1 rounded-lg text-xs font-bold ${
                        user.role === 'store' ? 'bg-amber-100 text-amber-700' :
                        user.role === 'pharmacy' ? 'bg-green-100 text-green-700' :
                        'bg-gray-100 text-gray-700'
                      }`}>
                        {roleLabels[user.role] || user.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {user.role === 'store' && (
                        <div className="flex gap-1">
                          {pending ? (
                            <div className="flex items-center gap-2">
                              <span className="px-3 py-1 bg-yellow-100 text-yellow-700 text-xs rounded-lg font-bold">
                                طلب معلق ({pending.plan === 'pro' ? '$15' : '$5'})
                              </span>
                              <button
                                onClick={() => handleCancelRequest(pending.id)}
                                disabled={sendLoading === pending.id}
                                className="px-3 py-1 bg-red-100 text-red-600 text-xs rounded-lg font-bold hover:bg-red-200 disabled:opacity-50"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setPlanModal(user.id)}
                              disabled={sendLoading === user.id}
                              className="px-3 py-1 bg-blue-500 text-white text-xs rounded-lg font-bold hover:bg-blue-600 disabled:opacity-50"
                            >
                              {sendLoading === user.id ? '...' : 'إرسال طلب ترقية'}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
              {users.length === 0 && (
                <tr><td colSpan="4" className="px-4 py-6 text-center text-gray-500">لا توجد حسابات بعد.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Plan selection modal */}
      {planModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setPlanModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-gray-900 mb-4">اختر خطة الترقية</h3>
            <p className="text-sm text-gray-600 mb-4">أرسل طلب ترقية للمستخدم. المستخدم يقبل أو يرفض.</p>

            <div className="space-y-3 mb-6">
              <button
                onClick={() => handleSendRequest(planModal, 'basic')}
                className="w-full p-4 border-2 border-gray-200 rounded-xl text-right hover:border-blue-400 hover:bg-blue-50 transition-all"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-gray-900">الأساسي — $5</p>
                    <p className="text-sm text-gray-500">500 منتج كحد أقصى</p>
                  </div>
                  <span className="text-2xl font-black text-blue-600">$5</span>
                </div>
              </button>

              <button
                onClick={() => handleSendRequest(planModal, 'pro')}
                className="w-full p-4 border-2 border-accent-400 bg-accent-50 rounded-xl text-right hover:bg-accent-100 transition-all"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-gray-900">الاحترافي — $15</p>
                    <p className="text-sm text-gray-500">عدد مفتوح من المنتجات</p>
                  </div>
                  <span className="text-2xl font-black text-accent-600">$15</span>
                </div>
              </button>
            </div>

            <button
              onClick={() => setPlanModal(null)}
              className="w-full px-4 py-2 bg-gray-100 text-gray-600 rounded-xl font-bold hover:bg-gray-200 transition-all"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const Input = ({ label, value, onChange, type = 'text' }) => (
  <div>
    <label className="block text-sm font-semibold text-gray-700 mb-2">{label}</label>
    <input type={type} required value={value} onChange={(e) => onChange(e.target.value)} className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-accent-500 focus:border-transparent" />
  </div>
)

export default AdminUserManagement
