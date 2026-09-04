import { useState, useEffect } from 'react'
import axios from '../axios.js'

const roleLabels = {
  admin: 'مدير',
  pharmacy: 'صيدلية',
  drug_store: 'مذخر',
  supplier: 'مجهز',
  cashier: 'كاشير مبيعات',
  worker: 'عامل',
  captain: 'مندوب',
}

function AdminControl() {
  const [tab, setTab] = useState('users')
  const [users, setUsers] = useState([])
  const [plans, setPlans] = useState([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [codes, setCodes] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)

  const [assignTarget, setAssignTarget] = useState(null)
  const [assignForm, setAssignForm] = useState({ plan_id: '', duration_days: 30 })

  const [genForm, setGenForm] = useState({ plan_id: '', count: 10, duration_days: 30 })

  const [upgradeSettings, setUpgradeSettings] = useState({ whatsapp: '', plans: { basic: { price: '5', limit: '500' }, pro: { price: '15', limit: 'unlimited', yearly_discount: '10' }, enterprise: { price: '35', limit: 'unlimited' } } })
  const [settingsLoading, setSettingsLoading] = useState(false)

  const fetchPlans = async () => {
    try {
      const res = await axios.get('/subscription/plans')
      setPlans(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const fetchUsers = async (query = '') => {
    try {
      const params = {}
      if (search) params.search = search
      if (roleFilter) params.role = roleFilter
      const res = await axios.get('/admin/control/users', { params })
      setUsers(res.data.data || [])
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل المستخدمين')
    }
  }

  const fetchCodes = async () => {
    try {
      const res = await axios.get('/admin/control/activation-codes')
      setCodes(res.data.data || [])
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل الأكواد')
    }
  }

  useEffect(() => {
    fetchPlans()
    fetchUsers()
    fetchUpgradeSettings()
  }, [])

  useEffect(() => {
    if (tab === 'codes') fetchCodes()
  }, [tab])

  const fetchUpgradeSettings = async () => {
    try {
      const res = await axios.get('/settings/upgrade')
      setUpgradeSettings(res.data)
    } catch (err) {}
  }

  const saveUpgradeSettings = async () => {
    setSettingsLoading(true)
    setError(null)
    try {
      await axios.post('/settings/upgrade', upgradeSettings)
      setMessage('تم حفظ إعدادات الترقية')
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر حفظ الإعدادات')
    } finally {
      setSettingsLoading(false)
    }
  }

  const handleToggleSuspend = async (user) => {
    try {
      const res = await axios.post(`/admin/control/users/${user.id}/toggle-suspend`)
      setMessage(res.data.message)
      setError(null)
      fetchUsers()
    } catch (err) {
      setError(err.response?.data?.message || 'فشلت العملية')
    }
  }

  const handleAssign = async (e) => {
    e.preventDefault()
    try {
      const res = await axios.post(`/admin/control/users/${assignTarget.id}/subscription`, assignForm)
      setMessage(res.data.message)
      setError(null)
      setAssignTarget(null)
      fetchUsers()
    } catch (err) {
      setError(err.response?.data?.message || 'فشل تفعيل الباقة')
    }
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

  const currentPlanOf = (user) => {
    const subs = user.subscriptions
    if (!subs || subs.length === 0) return null
    const sub = subs[0]
    const active = sub.status === 'active' && new Date(sub.ends_at) >= new Date()
    return {
      name: sub.plan?.name || '؟',
      endsAt: sub.ends_at,
      active,
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-black text-gray-900 dark:text-white">التحكم بالنظام</h1>

      {message && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-emerald-500 font-black">✕</button>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 font-bold flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 font-black">✕</button>
        </div>
      )}

      <div className="flex gap-2">
        <button
          onClick={() => setTab('users')}
          className={`px-6 py-2.5 rounded-xl font-bold transition-all ${tab === 'users' ? 'bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}
        >
          المستخدمون
        </button>
        <button
          onClick={() => setTab('codes')}
          className={`px-6 py-2.5 rounded-xl font-bold transition-all ${tab === 'codes' ? 'bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}
        >
          أكواد التفعيل
        </button>
        <button
          onClick={() => setTab('settings')}
          className={`px-6 py-2.5 rounded-xl font-bold transition-all ${tab === 'settings' ? 'bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}
        >
          إعدادات الترقية
        </button>
      </div>

      {tab === 'users' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-4 flex gap-3 flex-wrap border-b border-gray-200 dark:border-gray-700">
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); fetchUsers(e.target.value) }}
              placeholder="بحث بالاسم أو البريد..."
              className="flex-1 min-w-[200px] px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-yellow-500"
            />
            <select
              value={roleFilter}
              onChange={(e) => { setRoleFilter(e.target.value); fetchUsers(e.target.value) }}
              className="px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none"
            >
              <option value="">كل الأدوار</option>
              {Object.entries(roleLabels).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الاسم</th>
                  <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">البريد</th>
                  <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الدور</th>
                  <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الباقة</th>
                  <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الحالة</th>
                  <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const plan = currentPlanOf(user)
                  const suspended = !!user.suspended_at
                  return (
                    <tr key={user.id} className="border-t border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700">
                      <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{user.name}</td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300" dir="ltr">{user.email}</td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">{roleLabels[user.role] || user.role}</td>
                      <td className="px-4 py-3 text-sm">
                        {plan ? (
                          <span className="font-bold text-gray-900 dark:text-white">{plan.name}</span>
                        ) : (
                          <span className="text-gray-400">لا يوجد</span>
                        )}
                        {plan && (
                          <span className={`block text-xs ${plan.active ? 'text-emerald-600' : 'text-red-500'}`}>
                            {plan.active ? `حتى ${plan.endsAt}` : 'منتهي'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${suspended ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          {suspended ? 'موقوف' : 'نشط'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2 flex-wrap">
                          {user.role !== 'admin' && (
                            <button
                              onClick={() => handleToggleSuspend(user)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${suspended ? 'bg-emerald-500 text-white hover:bg-emerald-600' : 'bg-red-500 text-white hover:bg-red-600'}`}
                            >
                              {suspended ? 'إعادة تفعيل' : 'إيقاف'}
                            </button>
                          )}
                          {user.role !== 'admin' && (
                            <button
                              onClick={() => { setAssignTarget(user); setAssignForm({ plan_id: plans[0]?.id || '', duration_days: 30 }) }}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-gray-900 hover:bg-amber-600 transition-all"
                            >
                              تفعيل باقة
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {users.length === 0 && <p className="p-8 text-center text-gray-400 font-bold">لا يوجد مستخدمون</p>}
          </div>
        </div>
      )}

      {tab === 'codes' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm p-6">
            <h3 className="text-xl font-black text-gray-900 dark:text-white mb-4">توليد أكواد تفعيل</h3>
            <form onSubmit={handleGenerate} className="flex gap-3 flex-wrap items-end">
              <div className="flex-1 min-w-[180px]">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">الباقة</label>
                <select
                  value={genForm.plan_id}
                  onChange={(e) => setGenForm({ ...genForm, plan_id: e.target.value })}
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none"
                >
                  <option value="">اختار الباقة</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>{plan.name}</option>
                  ))}
                </select>
              </div>
              <div className="w-32">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">العدد</label>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={genForm.count}
                  onChange={(e) => setGenForm({ ...genForm, count: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none"
                />
              </div>
              <div className="w-32">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">المدة (يوم)</label>
                <input
                  type="number"
                  min="1"
                  value={genForm.duration_days}
                  onChange={(e) => setGenForm({ ...genForm, duration_days: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-6 py-2.5 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 rounded-xl font-bold hover:shadow-xl transition-all"
              >
                توليد
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الكود</th>
                    <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الباقة</th>
                    <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">المدة</th>
                    <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">الحالة</th>
                    <th className="px-4 py-3 text-xs font-black text-gray-500 dark:text-gray-300">المستخدم</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map((c) => (
                    <tr key={c.id} className="border-t border-gray-100 dark:border-gray-700">
                      <td className="px-4 py-3 font-mono font-bold text-gray-900 dark:text-white" dir="ltr">{c.code}</td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">{c.plan?.name}</td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">{c.duration_days} يوم</td>
                      <td className="px-4 py-3">
                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${c.used_at ? 'bg-gray-100 text-gray-500' : 'bg-emerald-100 text-emerald-700'}`}>
                          {c.used_at ? 'مستخدم' : 'متاح'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {c.user ? `${c.user.name} (${c.user.email})` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {codes.length === 0 && <p className="p-8 text-center text-gray-400 font-bold">لا توجد أكواد</p>}
            </div>
          </div>
        </div>
      )}

      {assignTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setAssignTarget(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-md shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-black text-gray-900 dark:text-white">تفعيل باقة لـ {assignTarget.name}</h3>
              <button onClick={() => setAssignTarget(null)} className="text-gray-400 hover:text-gray-600 font-black text-xl">✕</button>
            </div>
            <form onSubmit={handleAssign} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">الباقة</label>
                <select
                  value={assignForm.plan_id}
                  onChange={(e) => setAssignForm({ ...assignForm, plan_id: e.target.value })}
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none"
                >
                  <option value="">اختار الباقة</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>{plan.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">المدة (يوم)</label>
                <input
                  type="number"
                  min="1"
                  value={assignForm.duration_days}
                  onChange={(e) => setAssignForm({ ...assignForm, duration_days: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full px-6 py-3 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 rounded-xl font-bold hover:shadow-xl transition-all"
              >
                تفعيل
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm p-6 space-y-6">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white">إعدادات صفحة الترقية</h3>

          <div>
            <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">رقم الواتساب</label>
            <input
              type="text"
              value={upgradeSettings.whatsapp || ''}
              onChange={(e) => setUpgradeSettings({ ...upgradeSettings, whatsapp: e.target.value })}
              placeholder="964XXXXXXXXXX"
              className="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-yellow-500"
            />
            <p className="text-xs text-gray-500 mt-1">بدون + — مثال: 9647701234567</p>
          </div>

          <div className="border-t border-gray-200 dark:border-gray-700 pt-6">
            <h4 className="font-bold text-gray-900 dark:text-white mb-4">الأسعار والخطط</h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-gray-50 dark:bg-gray-700 rounded-xl p-4">
                <p className="font-bold text-gray-900 dark:text-white mb-3">الأساسي</p>
                <div className="space-y-2">
                  <div>
                    <label className="text-xs text-gray-500">السعر ($)</label>
                    <input type="text" value={upgradeSettings.plans?.basic?.price || '5'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, basic: { ...upgradeSettings.plans?.basic, price: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">الحد الأقصى</label>
                    <input type="text" value={upgradeSettings.plans?.basic?.limit || '500'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, basic: { ...upgradeSettings.plans?.basic, limit: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                </div>
              </div>

              <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-300 dark:border-yellow-700 rounded-xl p-4">
                <p className="font-bold text-yellow-700 dark:text-yellow-400 mb-3">الاحترافي ⭐</p>
                <div className="space-y-2">
                  <div>
                    <label className="text-xs text-gray-500">السعر ($)</label>
                    <input type="text" value={upgradeSettings.plans?.pro?.price || '15'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, pro: { ...upgradeSettings.plans?.pro, price: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">الحد الأقصى</label>
                    <input type="text" value={upgradeSettings.plans?.pro?.limit || 'unlimited'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, pro: { ...upgradeSettings.plans?.pro, limit: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">خصم السنوي (%)</label>
                    <input type="text" value={upgradeSettings.plans?.pro?.yearly_discount || '10'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, pro: { ...upgradeSettings.plans?.pro, yearly_discount: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-gray-700 rounded-xl p-4">
                <p className="font-bold text-gray-900 dark:text-white mb-3">المؤسساتي</p>
                <div className="space-y-2">
                  <div>
                    <label className="text-xs text-gray-500">السعر ($)</label>
                    <input type="text" value={upgradeSettings.plans?.enterprise?.price || '35'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, enterprise: { ...upgradeSettings.plans?.enterprise, price: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">الحد الأقصى</label>
                    <input type="text" value={upgradeSettings.plans?.enterprise?.limit || 'unlimited'}
                      onChange={(e) => setUpgradeSettings({ ...upgradeSettings, plans: { ...upgradeSettings.plans, enterprise: { ...upgradeSettings.plans?.enterprise, limit: e.target.value } } })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-600 text-gray-900 dark:text-white text-sm" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={saveUpgradeSettings}
            disabled={settingsLoading}
            className="px-8 py-3 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 rounded-xl font-bold hover:shadow-lg transition-all disabled:opacity-50"
          >
            {settingsLoading ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
          </button>
        </div>
      )}
    </div>
  )
}

export default AdminControl
