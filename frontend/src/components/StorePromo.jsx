import { useState, useEffect } from 'react'
import axios from '../axios.js'

function StorePromo({ user, onUpgraded }) {
  const [settings, setSettings] = useState(null)
  const [request, setRequest] = useState(null)
  const [mySelfRequest, setMySelfRequest] = useState(null)
  const [selectedPlan, setSelectedPlan] = useState('pro')
  const [phone, setPhone] = useState(user?.phone || '')
  const [storeName, setStoreName] = useState(user?.store_name || user?.name || '')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    fetchSettings()
    fetchPendingRequest()
    fetchMySelfRequest()
  }, [])

  // Poll profile every 5 seconds to detect when admin upgrades the account
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await axios.get('/user/profile')
        const updatedUser = res.data.user
        if (updatedUser && updatedUser.role !== 'store') {
          clearInterval(interval)
          if (onUpgraded) onUpgraded(updatedUser)
        }
      } catch (err) {}
    }, 5000)
    return () => clearInterval(interval)
  }, [onUpgraded])

  const fetchSettings = async () => {
    try {
      const res = await axios.get('/settings/upgrade')
      setSettings(res.data)
    } catch (err) {
      setSettings({
        whatsapp: '',
        plans: {
          basic: { price: '5', limit: '500' },
          pro: { price: '15', limit: 'unlimited', yearly_discount: '10' },
          enterprise: { price: '35', limit: 'unlimited' },
        },
      })
    }
  }

  const fetchPendingRequest = async () => {
    try {
      const res = await axios.get('/store/upgrade-request')
      setRequest(res.data.request || null)
    } catch (err) {}
  }

  const fetchMySelfRequest = async () => {
    try {
      const res = await axios.get('/store/upgrade-request/self')
      setMySelfRequest(res.data.request || null)
    } catch (err) {}
  }

  const handleAccept = async () => {
    if (!request) return
    setLoading(true)
    setError(null)
    try {
      const res = await axios.post(`/store/upgrade-request/${request.id}/accept`)
      setMessage(res.data.message)
      setRequest(null)
      if (onUpgraded) onUpgraded(res.data.user)
    } catch (err) {
      setError(err.response?.data?.message || 'تعذّر قبول الطلب')
    } finally {
      setLoading(false)
    }
  }

  const handleDecline = async () => {
    if (!request) return
    setLoading(true)
    setError(null)
    try {
      await axios.post(`/store/upgrade-request/${request.id}/decline`)
      setRequest(null)
      setMessage('تم رفض طلب الترقية')
    } catch (err) {
      setError(err.response?.data?.message || 'تعذّر رفض الطلب')
    } finally {
      setLoading(false)
    }
  }

  const handleSelfRequest = async () => {
    setLoading(true)
    setError(null)
    setMessage(null)
    try {
      const res = await axios.post('/store/upgrade-request/self', {
        plan: selectedPlan,
        phone: phone,
        store_name: storeName,
      })
      setMessage(res.data.message)
      fetchMySelfRequest()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذّر إرسال الطلب')
    } finally {
      setLoading(false)
    }
  }

  const openWhatsApp = () => {
    const phone = settings?.whatsapp || ''
    const msg = encodeURIComponent(`مرحباً، أريد ترقية حساب المتجر إلى صيدلية. الخطة: ${selectedPlan === 'pro' ? 'الاحترافي' : selectedPlan === 'enterprise' ? 'المؤسساتي' : 'الأساسي'}. المستخدم: ${user?.name || ''}`)
    window.open(`https://wa.me/${phone.replace(/[^0-9]/g, '')}?text=${msg}`, '_blank')
  }

  if (!settings) {
    return <div className="flex items-center justify-center py-20"><div className="w-8 h-8 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin"></div></div>
  }

  const plans = [
    {
      id: 'basic',
      name: 'الأساسي',
      price: settings.plans.basic.price,
      limit: `${settings.plans.basic.limit} منتج`,
      focused: false,
      features: ['نقطة البيع', 'إدارة المخزون', 'التقارير', 'المساعد الذكي', 'المتجر + الطلبات'],
    },
    {
      id: 'pro',
      name: 'الاحترافي',
      price: settings.plans.pro.price,
      limit: 'عدد مفتوح',
      focused: true,
      discount: settings.plans.pro.yearly_discount,
      features: ['كل مميزات الأساسي', 'مخازن متعددة', 'مرتجعات + ضمان', 'بنك التحذيرات', 'سجل العمليات', 'إدارة المستخدمين + المهام', 'كل المميزات المتقدمة'],
    },
    {
      id: 'enterprise',
      name: 'المؤسساتي',
      price: settings.plans.enterprise.price,
      limit: 'عدد مفتوح',
      focused: false,
      features: ['كل مميزات الاحترافي', 'حسابات فرعية متعددة', 'دعم فني مخصص', 'تقارير متقدمة', 'API متكامل'],
    },
  ]

  return (
    <div className="max-w-4xl mx-auto space-y-8 py-8">
      <div className="text-center">
        <img src="/dawmak-mark.svg" alt="DAWMAK" className="w-24 h-24 rounded-3xl object-contain bg-white p-3 mx-auto mb-6 shadow-2xl ring-1 ring-accent-200" />
        <h1 className="text-4xl font-black text-gray-900 mb-2" dir="ltr">DAWMAK</h1>
        <p className="text-xl text-gray-500 font-semibold">ترقية إلى حساب صيدلية</p>
      </div>

      {message && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-center">{message}</div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 font-bold text-center">{error}</div>
      )}

      {/* Pending request FROM admin (accept/decline) */}
      {request && (
        <div className="bg-gradient-to-br from-amber-50 to-yellow-50 border-2 border-amber-400 rounded-2xl p-6 shadow-lg">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-xl bg-amber-500 flex items-center justify-center">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
            </div>
            <div>
              <h3 className="font-black text-gray-900 text-lg">طلب ترقية من المدير</h3>
              <p className="text-sm text-gray-600">المدير يطلب ترقية حسابك إلى صيدلية</p>
            </div>
          </div>

          <div className="bg-white rounded-xl p-4 mb-4 border border-amber-200">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600">الخطة المقترحة</span>
              <span className="font-bold text-amber-700">
                {request.plan === 'enterprise' ? 'المؤسساتي' : request.plan === 'pro' ? 'الاحترافي' : 'الأساسي'} — ${request.plan === 'enterprise' ? settings.plans.enterprise.price : request.plan === 'pro' ? settings.plans.pro.price : settings.plans.basic.price}
              </span>
            </div>
          </div>

          <div className="flex gap-3">
            <button onClick={handleDecline} disabled={loading} className="px-6 py-3 bg-gray-200 text-gray-700 rounded-xl font-bold hover:bg-gray-300 transition-all disabled:opacity-50">رفض</button>
            <button onClick={handleAccept} disabled={loading} className="flex-1 px-8 py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-black text-lg hover:shadow-xl transition-all disabled:opacity-50">
              {loading ? 'جارٍ المعالجة...' : 'قبول الترقية'}
            </button>
          </div>
        </div>
      )}

      {/* Self-request pending */}
      {mySelfRequest && !request && (
        <div className="bg-blue-50 border-2 border-blue-300 rounded-2xl p-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500 flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="font-bold text-blue-900">طلبك قيد المراجعة</p>
              <p className="text-sm text-blue-600">أرسلت طلب ترقية — المدير يراجعه الآن</p>
            </div>
          </div>
        </div>
      )}

      {/* Plans */}
      <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-8">
        <h2 className="text-2xl font-black text-gray-900 mb-2 text-center">خطط الاشتراك</h2>
        <p className="text-center text-gray-500 text-sm mb-6">اختر الخطة المناسبة لصيدليتك</p>

        {/* Phone & Store Name Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">اسم الصيدلية / المتجر</label>
            <input
              type="text"
              value={storeName}
              onChange={e => setStoreName(e.target.value)}
              placeholder="أدخل اسم الصيدلية"
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-amber-400 focus:outline-none transition-all text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">رقم الجوال</label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="05XXXXXXXX"
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-amber-400 focus:outline-none transition-all text-sm font-semibold"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {plans.map(plan => (
            <button
              key={plan.id}
              onClick={() => setSelectedPlan(plan.id)}
              className={`relative rounded-2xl border-2 p-6 text-right transition-all ${
                selectedPlan === plan.id
                  ? plan.focused
                    ? 'border-yellow-500 bg-yellow-50 shadow-xl scale-[1.02]'
                    : 'border-blue-500 bg-blue-50 shadow-lg'
                  : plan.focused
                    ? 'border-yellow-300 bg-yellow-50/50 shadow-md'
                    : 'border-gray-200 bg-gray-50 hover:border-gray-300'
              }`}
            >
              {plan.focused && (
                <span className="absolute -top-3 right-4 px-3 py-1 bg-yellow-500 text-white text-[10px] font-bold rounded-full shadow-lg">
                  الأكثر طلباً
                </span>
              )}
              {plan.id === 'enterprise' && (
                <span className="absolute -top-3 right-4 px-3 py-1 bg-gray-700 text-white text-[10px] font-bold rounded-full">
                  متقدم
                </span>
              )}

              <h3 className="font-black text-gray-900 text-lg mb-1">{plan.name}</h3>

              <div className="mb-3">
                <span className="text-4xl font-black text-yellow-600">${plan.price}</span>
                <span className="text-sm text-gray-500 font-semibold mr-1">/ شهرياً</span>
              </div>

              {plan.discount && (
                <div className="inline-block px-3 py-1 bg-green-100 text-green-700 text-xs font-bold rounded-lg mb-3">
                  خصم {plan.discount}% اذا اشتراك سنوي
                </div>
              )}

              <div className="inline-block px-3 py-1 bg-gray-200 text-gray-700 text-xs font-bold rounded-lg mb-4">
                {plan.limit}
              </div>

              <ul className="space-y-2">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm text-gray-700">
                    <svg className="w-4 h-4 text-green-500 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                    {f}
                  </li>
                ))}
              </ul>
            </button>
          ))}
        </div>

        {/* Action buttons */}
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          <button
            onClick={handleSelfRequest}
            disabled={loading || !!request || !!mySelfRequest}
            className="flex-1 px-6 py-4 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 rounded-xl font-black text-lg hover:shadow-xl transition-all disabled:opacity-50"
          >
            {loading ? 'جارٍ الإرسال...' : request ? 'يوجد طلب من المدير' : mySelfRequest ? 'طلبك قيد المراجعة' : 'إرسال طلب ترقية'}
          </button>

          {settings.whatsapp && (
            <button
              onClick={openWhatsApp}
              className="flex items-center justify-center gap-2 px-6 py-4 bg-green-500 text-white rounded-xl font-black text-lg hover:bg-green-600 hover:shadow-xl transition-all"
            >
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              تواصل عبر واتساب
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default StorePromo
