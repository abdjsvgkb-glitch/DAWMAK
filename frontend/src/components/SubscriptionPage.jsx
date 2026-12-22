import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import axios from '../axios.js'
import { SUPPORT } from '../branding.js'

const fmtNum = (n) => Number(n || 0).toLocaleString('en-US')
const currency = 'د.ع'

/* Each role's default landing page (used for "الانتقال إلى لوحة التحكم"). */
const DASHBOARD_BY_ROLE = {
  pharmacy: '/dashboard',
  drug_store: '/dashboard',
  cashier: '/pos',
  supplier: '/supplier/orders',
  worker: '/worker/tasks',
  captain: '/captain',
  store: '/marketplace',
}

function SubscriptionPage({ user, onUpgraded }) {
  const [myData, setMyData] = useState(null)
  const [plans, setPlans] = useState([])
  const [usdRate, setUsdRate] = useState(1500)
  const [billing, setBilling] = useState('monthly')
  const [loading, setLoading] = useState(true)

  // Business type (متجر / صيدلية / مذخر) — derives from account_type first,
  // falling back to the role only for legacy accounts.
  const normalizeType = (v) => {
    const s = String(v || '').trim().toLowerCase()
    if (['drug_store', 'drugstore', 'مذخر'].includes(s)) return 'drug_store'
    if (['store', 'متجر'].includes(s)) return 'store'
    if (['pharmacy', 'صيدلية'].includes(s)) return 'pharmacy'
    return null
  }
  const accountType = normalizeType(user?.account_type) || normalizeType(user?.role)

  // Checkout / review
  const [reviewPlan, setReviewPlan] = useState(null)
  const [redirecting, setRedirecting] = useState(false)

  // Payment outcome
  const [paymentState, setPaymentState] = useState(null) // success | failed | cancelled

  // Activation code (optional secondary flow)
  const [showCode, setShowCode] = useState(false)
  const [code, setCode] = useState('')
  const [activating, setActivating] = useState(false)
  const [codeMsg, setCodeMsg] = useState(null)
  const [codeError, setCodeError] = useState(null)

  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)

  // Manual payment request (secondary fallback — NOT the primary method)
  const [showManual, setShowManual] = useState(false)
  const [manualForm, setManualForm] = useState({ name: '', phone: '', notes: '' })
  const [manualPlanId, setManualPlanId] = useState('')
  const [manualBilling, setManualBilling] = useState('monthly')
  const [sendingManual, setSendingManual] = useState(false)

  const fetchData = async () => {
    try {
      const [myRes, plansRes, rateRes] = await Promise.all([
        axios.get('/subscription/my'),
        axios.get('/subscription/plans'),
        axios.get('/settings/usd-rate').catch(() => ({ data: { rate: 1500 } })),
      ])
      setMyData(myRes.data)
      setPlans(plansRes.data)
      if (rateRes?.data?.rate) setUsdRate(Number(rateRes.data.rate))
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل بيانات الاشتراك')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const outcome = params.get('payment')
    if (outcome === 'success') setPaymentState('success')
    else if (outcome === 'failed') setPaymentState('failed')
    else if (outcome === 'cancelled') setPaymentState('cancelled')
    fetchData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // After a successful payment, refresh the profile: a Store (متجر) that paid
  // for a Pharmacy plan is converted to Pharmacy on the backend. We detect that
  // here so the UI (and the stored user) reflects the new pharmacy business
  // type and the success action routes to the pharmacy dashboard.
  useEffect(() => {
    if (paymentState !== 'success') return
    let cancelled = false
    const refresh = async () => {
      try {
        const res = await axios.get('/user/profile')
        const updated = res.data?.user
        if (!updated || cancelled) return
        const nextType = normalizeType(updated.account_type) || normalizeType(updated.role)
        if (nextType === 'pharmacy' && accountType === 'store' && onUpgraded) {
          onUpgraded(updated)
        } else if (typeof onUpgraded === 'function' && accountType === 'store') {
          onUpgraded(updated)
        }
      } catch (e) { /* stale profile — ignore */ }
    }
    refresh()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentState])

  /* ---- Price helpers (must mirror backend PaymentController) ---- */
  const rate = () => Number(usdRate) || 1500
  // The backend resolves the effective price per the authenticated customer's
  // account type (pharmacy / drug store). Prefer those server-computed values
  // so displayed == charged; fall back to the raw columns for unlogged cases.
  const monthlyUsd = (plan) => Number(plan.effective_monthly_price ?? plan.monthly_price ?? plan.price ?? 0)
  const effectiveYearlyUsd = (plan) => (plan.effective_yearly_price != null ? Number(plan.effective_yearly_price) : (plan.yearly_price != null ? Number(plan.yearly_price) : monthlyUsd(plan) * 12 * 0.80))
  const monthlyIqd = (plan) => Math.round(monthlyUsd(plan) * rate())
  const yearlyTotalIqd = (plan) => Math.round(effectiveYearlyUsd(plan) * rate())
  const originalYearlyIqd = (plan) => Math.round(monthlyUsd(plan) * 12 * rate())
  const savingPct = (plan) => {
    const m = monthlyUsd(plan)
    const y = effectiveYearlyUsd(plan)
    if (!m) return 0
    return Math.max(0, Math.round((100 * (m * 12 - y)) / (m * 12)))
  }
  // Amount the backend will charge for the selected billing period.
  const finalIqd = (plan) => (billing === 'yearly' ? yearlyTotalIqd(plan) : monthlyIqd(plan))
  const originalIqd = (plan) => (billing === 'yearly' ? originalYearlyIqd(plan) : monthlyIqd(plan))

  /* ---- Activation code (optional) ---- */
  const handleActivate = async (e) => {
    e.preventDefault()
    if (!code.trim()) return
    setActivating(true)
    setCodeMsg(null)
    setCodeError(null)
    try {
      const res = await axios.post('/subscription/activate', { code: code.trim() })
      setCodeMsg(res.data.message)
      setCode('')
      setShowCode(false)
      await fetchData()
    } catch (err) {
      setCodeError(err.response?.data?.message || 'كود التفعيل غير صحيح أو مستخدم.')
    } finally {
      setActivating(false)
    }
  }

  /* ---- Checkout flow ---- */
  const openReview = (plan) => {
    setError(null)
    setReviewPlan(plan)
  }

  const closeReview = () => {
    if (redirecting) return
    setReviewPlan(null)
  }

  const confirmCheckout = async () => {
    if (!reviewPlan) return
    setRedirecting(true)
    setError(null)
    try {
      const res = await axios.post('/payment/checkout', { plan_id: reviewPlan.id, billing })
      const redirect = res.data.redirect_url
      if (!redirect) {
        // Some providers may return an immediate success message.
        window.location.href = '/subscription/payment/success'
        return
      }
      window.location.href = redirect
    } catch (err) {
      setError('تعذر بدء عملية الدفع. حاول مرة أخرى أو استخدم الدفع اليدوي.')
      setMessage(null)
      setRedirecting(false)
      setReviewPlan(null)
    }
  }

  /* ---- Manual payment request (fallback) ---- */
  const openManual = (plan) => {
    setError(null)
    setManualPlanId(plan?.id ?? '')
    setManualForm({ name: user?.name || '', phone: user?.phone || '', notes: '' })
    setShowManual(true)
  }

  const submitManual = async (e) => {
    e.preventDefault()
    if (!manualPlanId) return
    setSendingManual(true)
    setError(null)
    try {
      await axios.post('/payment/manual', {
        plan_id: manualPlanId,
        billing: manualBilling,
        name: manualForm.name || undefined,
        phone: manualForm.phone || undefined,
        notes: manualForm.notes || undefined,
      })
      setShowManual(false)
      setMessage('تم استلام طلبك. سيتواصل الدعم لتأكيد الباقة وطريقة الدفع، وبعد التحقق من المبلغ يفعّل المشرف اشتراكك.')
    } catch (err) {
      setError('تعذر إرسال طلب الدفع اليدوي. حاول مرة أخرى.')
    } finally {
      setSendingManual(false)
    }
  }

  const subscription = myData?.subscription
  const endDate = subscription?.ends_at ? new Date(`${String(subscription.ends_at).slice(0, 10)}T00:00:00`) : null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const isActive = subscription && subscription.status === 'active' && endDate && endDate >= today
  const daysLeft = subscription && isActive
    ? Math.max(0, Math.ceil((endDate - today) / 86400000))
    : 0

  const currentPlanId = subscription?.plan_id
  const isTrial = currentPlanId != null && plans.find((p) => p.id === currentPlanId)?.is_trial

  const ctaFor = (plan) => {
    const isCurrent = currentPlanId === plan.id
    if (isCurrent && isActive) return { disabled: true, label: 'خطتك الحالية', tone: 'current' }
    if (isCurrent && !isActive) return { disabled: false, label: 'تجديد الاشتراك', tone: 'cta' }
    const p = monthlyIqd(plan)
    const cur = monthlyIqd(subscription?.plan ?? {})
    if (currentPlanId && cur != null && p > cur) return { disabled: false, label: 'الترقية إلى ' + plan.name, tone: 'cta' }
    if (currentPlanId && cur != null && p < cur) return { disabled: false, label: 'خفض الاشتراك إلى ' + plan.name, tone: 'neutral' }
    return { disabled: false, label: p === 0 ? 'تفعيل ' + plan.name : 'اشترك الآن', tone: 'cta' }
  }

  const dashboardPath = DASHBOARD_BY_ROLE[String(user?.role || '').trim().toLowerCase()] || '/dashboard'

  const featureRows = (plan) => {
    const rows = []
    rows.push({ label: 'منتجات', value: plan.max_products != null ? fmtNum(plan.max_products) : 'غير محدود' })
    if (plan.max_users != null) rows.push({ label: 'موظفون', value: fmtNum(plan.max_users) })
    if (plan.max_branches != null) rows.push({ label: 'فروع', value: fmtNum(plan.max_branches) })
    if (plan.max_warehouses != null) rows.push({ label: 'مستودعات', value: fmtNum(plan.max_warehouses) })
    rows.push({ label: 'مدة الاشتراك', value: `${plan.duration_days || 30} يوم` })
    return rows
  }

  const featureFlags = (plan) => {
    const f = plan.features || {}
    return [
      f.reports && 'تقارير وتحليلات',
      f.ai && 'المساعد الذكي',
      f.import && 'استيراد المخزون',
      f.returns && 'نظام الاسترداد',
      f.bonus && 'البونص والضمان',
      f.multiBranch && 'فروع متعددة',
      f.pos && 'نقطة بيع متكاملة',
    ].filter(Boolean)
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-accent-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <span className="text-brand-700 dark:text-brand-200 font-semibold">جارٍ تحميل الاشتراك...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-7 md:space-y-10">

      {/* ===== Header ===== */}
      <header className="text-center space-y-3">
        <div className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-bold border ${
          paymentState === 'success' || isActive
            ? 'bg-success-50 dark:bg-success-500/10 text-success-700 dark:text-success-300 border-success-200 dark:border-success-500/20'
            : 'bg-accent-50 dark:bg-accent-500/10 text-accent-700 dark:text-accent-300 border-accent-200 dark:border-accent-500/20'
        }`}>
          {isActive ? (
            <>
              <span className="w-2 h-2 rounded-full bg-success-500" />
              خطتك الحالية نشطة — متبقي {daysLeft} يوم
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
              اختر خطتك وابدأ الاستفادة الآن
            </>
          )}
        </div>
        {accountType === 'store' ? (
          <>
            <h1 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white">ترقية المتجر إلى صيدلية</h1>
            <p className="max-w-xl mx-auto text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
              يمكنك الاستمرار باستخدام حساب المتجر المجاني دون أي اشتراك، أو الاشتراك بباقة صيدلية لفتح وظائف الصيدلية الكاملة. اختر خطة الصيدلية المناسبة وأكمل الدفع — سيتم ترقية حسابك إلى صيدلية بعد تأكيد نجاح الدفع.
            </p>
          </>
        ) : accountType === 'drug_store' ? (
          <>
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">اشتراكات المذاخر</h1>
            <p className="max-w-xl mx-auto text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
              اختر خطة المذخر التي تناسب حجم عملك، واستفد من مزايا متكاملة مع خصم سنوي يصل إلى 20٪.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white">اشتراك الصيدلية</h1>
            <p className="max-w-xl mx-auto text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
              اختر الخطة التي تناسب حجم الصيدلية، واستفد من مزايا متكاملة مع خصم سنوي يصل إلى 20٪. يمكنك الترقية أو تغيير باقتك في أي وقت.
            </p>
          </>
        )}
      </header>

      {/* ===== Payment outcome banner ===== */}
      {paymentState === 'success' && (
        <div className="rounded-2xl border border-success-200 dark:border-success-500/30 bg-success-50 dark:bg-success-500/10 p-6 shadow-soft">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-success-500 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-black text-success-800 dark:text-success-200">تم تفعيل اشتراكك بنجاح</h2>
                <p className="text-sm font-semibold text-success-700 dark:text-success-300 mt-0.5">
                  {subscription ? `باقتك «${subscription.plan?.name}» نشطة الآن.` : 'تم تأكيد عملية الدفع بنجاح.'}
                </p>
              </div>
            </div>
            <Link to={dashboardPath} className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-accent-600 hover:bg-accent-700 text-white rounded-xl font-black transition-all shadow-lg shadow-accent-600/25 active:scale-[0.98]">
              الانتقال إلى لوحة التحكم
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 8l4 4m0 0l-4 4m4-4H3" />
              </svg>
            </Link>
          </div>
        </div>
      )}
      {paymentState === 'failed' && (
        <div className="flex items-start gap-3 p-5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-800 dark:text-red-200 shadow-soft">
          <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div>
            <p className="font-black">تعذر إتمام عملية الدفع</p>
            <p className="text-sm font-semibold mt-0.5">لم يتم تفعيل اشتراكك. يمكنك المحاولة مرة أخرى أو اختيار طريقة دفع أخرى.</p>
          </div>
        </div>
      )}
      {paymentState === 'cancelled' && (
        <div className="flex items-start gap-3 p-5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-200 shadow-soft">
          <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div>
            <p className="font-black">تم إلغاء عملية الدفع</p>
            <p className="text-sm font-semibold mt-0.5">لم يتم خصم أي مبلغ. اشتراكك الحالي لم يتأثر.</p>
          </div>
        </div>
      )}

      {message && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-success-50 dark:bg-success-500/10 border border-success-200 dark:border-success-500/25 text-success-800 dark:text-success-200 font-bold shadow-soft">
          <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="flex-1">{message}</span>
          <button onClick={() => setMessage(null)} className="shrink-0 text-success-600 dark:text-success-300 hover:opacity-70" aria-label="إغلاق">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-800 dark:text-red-200 font-bold shadow-soft">
          <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="shrink-0 text-red-600 dark:text-red-300 hover:opacity-70" aria-label="إغلاق">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}

      {/* ===== Billing toggle ===== */}
      <section className="space-y-4">
        <div className="flex justify-center">
          <div className="inline-flex items-center rounded-full bg-brand-900 dark:bg-brand-950 p-1.5 shadow-inner">
            <button
              type="button"
              onClick={() => setBilling('monthly')}
              aria-pressed={billing === 'monthly'}
              className={`px-6 py-2.5 rounded-full text-sm sm:text-base font-bold transition-all duration-200 ${
                billing === 'monthly' ? 'bg-accent-600 text-white shadow-lg' : 'text-brand-200 dark:text-brand-300 hover:text-white'
              }`}
            >
              شهري
            </button>
            <button
              type="button"
              onClick={() => setBilling('yearly')}
              aria-pressed={billing === 'yearly'}
              className={`px-6 py-2.5 rounded-full text-sm sm:text-base font-bold transition-all duration-200 ${
                billing === 'yearly' ? 'bg-accent-600 text-white shadow-lg' : 'text-brand-200 dark:text-brand-300 hover:text-white'
              }`}
            >
              سنوي
            </button>
          </div>
        </div>
        {billing === 'yearly' && (
          <p className="text-center text-sm sm:text-base font-bold text-accent-600 dark:text-accent-300">
            وفّر 20٪ عند الاشتراك السنوي
          </p>
        )}
      </section>

      {/* ===== Pricing cards ===== */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6 items-stretch">
        {plans.map((plan) => {
          const isRecommended = plan.slug === 'smart'
          const isCurrent = currentPlanId === plan.id
          const cta = ctaFor(plan)
          const rows = featureRows(plan)
          const flags = featureFlags(plan)
          const pct = savingPct(plan)
          return (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl shadow-soft transition-all duration-200 hover:shadow-elevated ${
                isRecommended
                  ? 'border-2 border-accent-500 bg-gradient-to-b from-accent-50 to-white dark:from-accent-500/10 dark:to-brand-900 ring-1 ring-accent-500/20'
                  : isCurrent
                    ? 'border-2 border-success-500 bg-white dark:bg-brand-900'
                    : 'border border-gray-200 dark:border-brand-800 bg-white dark:bg-brand-900'
              }`}
            >
              {isRecommended && (
                <span className="absolute -top-3 right-1/2 translate-x-1/2 px-4 py-1 rounded-full bg-accent-600 text-white text-xs sm:text-sm font-black shadow-lg whitespace-nowrap">
                  الأكثر شيوعاً
                </span>
              )}
              {isCurrent && !isRecommended && (
                <span className="absolute -top-3 right-1/2 translate-x-1/2 px-4 py-1 rounded-full bg-success-500 text-white text-xs sm:text-sm font-black shadow-lg whitespace-nowrap">
                  خطتك الحالية
                </span>
              )}

              <div className="p-4 sm:p-6 flex flex-col flex-1">
                <div className="flex items-center justify-between mb-1">
                  <h3 className={`text-xl sm:text-2xl font-black ${isRecommended ? 'text-accent-700 dark:text-accent-300' : 'text-gray-900 dark:text-white'}`}>
                    {plan.name}
                  </h3>
                  {plan.is_trial && (
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200">
                      تجريبي
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed mb-5 min-h-[2.5rem]">
                  {plan.description}
                </p>

                {/* Price */}
                <div className="mb-5">
                  {billing === 'yearly' ? (
                    <>
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        {yearlyTotalIqd(plan) === 0 ? (
                          <span className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">مجاني</span>
                        ) : (
                          <span className={`text-2xl sm:text-3xl font-black ${isRecommended ? 'text-accent-700 dark:text-accent-300' : 'text-brand-900 dark:text-white'}`}>
                            {fmtNum(yearlyTotalIqd(plan))} <span className="text-base font-bold text-gray-500 dark:text-gray-400">{currency}</span>
                          </span>
                        )}
                        <span className="text-sm font-bold text-gray-400">/ سنة</span>
                      </div>
                      {yearlyTotalIqd(plan) !== 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-semibold text-gray-400 line-through">بدل {fmtNum(originalYearlyIqd(plan))} {currency}</span>
                          {pct > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-success-100 dark:bg-success-500/20 text-success-700 dark:text-success-300 font-black">
                              وفر {pct}٪
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      {monthlyIqd(plan) === 0 ? (
                        <span className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">مجاني</span>
                      ) : (
                        <span className={`text-2xl sm:text-3xl font-black ${isRecommended ? 'text-accent-700 dark:text-accent-300' : 'text-brand-900 dark:text-white'}`}>
                          {fmtNum(monthlyIqd(plan))} <span className="text-base font-bold text-gray-500 dark:text-gray-400">{currency}</span>
                        </span>
                      )}
                      <span className="text-sm font-bold text-gray-400">/ {plan.duration_days || 30} يوم</span>
                    </div>
                  )}
                </div>

                {/* Features / limits */}
                <div className="space-y-3 flex-1">
                  <p className="text-xs font-black text-gray-400 dark:text-gray-500 tracking-wide">المزايا والحدود</p>
                  <ul className="space-y-2">
                    {rows.map((r) => (
                      <li key={r.label} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2.5 text-gray-600 dark:text-gray-300">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${isRecommended ? 'bg-accent-100 dark:bg-accent-500/20' : 'bg-brand-100 dark:bg-brand-800'}`}>
                            <svg className="w-2.5 h-2.5 text-accent-600 dark:text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          </span>
                          <span className="font-semibold">{r.label}</span>
                        </span>
                        <span className="font-black text-gray-900 dark:text-white">{r.value}</span>
                      </li>
                    ))}
                    {flags.map((flag) => (
                      <li key={flag} className="flex items-center gap-2.5 text-sm text-gray-600 dark:text-gray-300">
                        <span className="w-4 h-4 rounded-full bg-brand-100 dark:bg-brand-800 flex items-center justify-center shrink-0">
                          <svg className="w-2.5 h-2.5 text-accent-600 dark:text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        </span>
                        <span className="font-semibold">{flag}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* CTA */}
                {!(isCurrent && isActive) ? (
                  <button
                    type="button"
                    onClick={() => openReview(plan)}
                    className={`mt-6 w-full px-6 py-3.5 rounded-xl text-sm sm:text-base font-black transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-accent-500 active:scale-[0.98] ${
                      cta.tone === 'neutral'
                        ? 'bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200 hover:bg-brand-200 dark:hover:bg-brand-700'
                        : 'bg-accent-600 text-white hover:bg-accent-700 shadow-lg shadow-accent-600/25'
                    }`}
                  >
                    {cta.label}
                  </button>
                ) : (
                  <div className="mt-6 w-full px-6 py-3.5 rounded-xl bg-success-500/10 border border-success-500/30 text-success-700 dark:text-success-300 text-sm font-black text-center flex items-center justify-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-success-500" />
                    خطتك الحالية
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </section>

      {/* ===== Current subscription detail ===== */}
      {subscription && (
        <section className={`rounded-2xl border p-6 shadow-soft ${isActive ? 'border-success-200 dark:border-success-500/30 bg-success-50/50 dark:bg-success-500/5' : 'border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5'}`}>
          <div className="flex items-center gap-3 mb-5">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isActive ? 'bg-success-500' : 'bg-amber-500'}`}>
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h2 className="text-xl font-black text-gray-900 dark:text-white">الخطة الحالية · <span className="text-accent-700 dark:text-accent-300">{subscription.plan?.name}</span></h2>
              <p className="text-sm font-semibold text-gray-500 dark:text-gray-400 mt-0.5">
                {isActive ? `نشطة — يتبقى ${daysLeft} يوم` : subscription.status === 'active' ? 'منتهية — قم بالتجديد' : `الحالة: ${subscription.status}`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-brand-900 rounded-xl p-3.5 border border-gray-100 dark:border-brand-800">
              <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mb-1">تاريخ البدء</p>
              <p className="font-black text-gray-900 dark:text-white text-sm">{subscription.starts_at || '—'}</p>
            </div>
            <div className="bg-white dark:bg-brand-900 rounded-xl p-3.5 border border-gray-100 dark:border-brand-800">
              <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mb-1">تاريخ الانتهاء</p>
              <p className="font-black text-gray-900 dark:text-white text-sm">{subscription.ends_at || '—'}</p>
            </div>
            <div className="bg-white dark:bg-brand-900 rounded-xl p-3.5 border border-gray-100 dark:border-brand-800">
              <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mb-1">فترة الفوترة</p>
              <p className="font-black text-gray-900 dark:text-white text-sm">{billing === 'yearly' ? 'سنوي' : 'شهري'}</p>
            </div>
            <div className="bg-white dark:bg-brand-900 rounded-xl p-3.5 border border-gray-100 dark:border-brand-800">
              <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mb-1">الحالة</p>
              <p className={`font-black text-sm ${isActive ? 'text-success-600 dark:text-success-300' : 'text-amber-600 dark:text-amber-300'}`}>
                {isActive ? 'نشط' : 'غير نشط'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ===== Optional activation code ===== */}
      <section className="rounded-2xl border border-gray-200 dark:border-brand-800 bg-white dark:bg-brand-900 p-6 shadow-soft">
        {!showCode ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
              هل لديك كود تفعيل مخصص تم إصداره لك؟
            </p>
            <button
              type="button"
              onClick={() => { setShowCode(true); setCodeError(null); setCodeMsg(null); }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-accent-200 dark:border-accent-500/30 text-accent-700 dark:text-accent-300 font-bold hover:bg-accent-50 dark:hover:bg-accent-500/10 transition-all shrink-0"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1119 9z" />
              </svg>
              لديك كود تفعيل؟
            </button>
          </div>
        ) : (
          <form onSubmit={handleActivate} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">تفعيل عبر الكود</h3>
              <button
                type="button"
                onClick={() => { setShowCode(false); setCode(''); setCodeError(null); setCodeMsg(null); }}
                className="text-sm font-bold text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                إلغاء
              </button>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
              أدخل كود التفعيل الخاص بك وسنفعّل باقتك عند التحقق من صحته.
            </p>
            <div className="flex gap-2 sm:gap-3">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="XXXX-XXXX-XXXX"
                dir="ltr"
                className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-gray-300 dark:border-brand-700 bg-white dark:bg-brand-950 text-gray-900 dark:text-white font-bold tracking-widest uppercase text-center sm:text-right focus:outline-none focus:ring-2 focus:ring-accent-500 focus:border-accent-500"
              />
              <button
                type="submit"
                disabled={activating || !code.trim()}
                className="px-5 py-3 bg-accent-600 hover:bg-accent-700 text-white rounded-xl font-black transition-all disabled:opacity-50 active:scale-[0.98] shrink-0"
              >
                {activating ? 'جارٍ التفعيل...' : 'تفعيل'}
              </button>
            </div>
            {codeMsg && <p className="text-sm font-bold text-success-600 dark:text-success-300">{codeMsg}</p>}
            {codeError && <p className="text-sm font-bold text-red-600 dark:text-red-300">{codeError}</p>}
          </form>
        )}
      </section>

      {/* ===== Manual payment request for launch ===== */}
      <section className="rounded-2xl border border-gray-200 dark:border-brand-800 bg-white dark:bg-brand-900 p-6 shadow-soft">
        {!showManual ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-lg font-black text-gray-900 dark:text-white">الدفع اليدوي</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium mt-1">
                الدفع الإلكتروني غير متاح حالياً. أرسل طلبك، وسيتواصل معك الدعم لتأكيد الباقة وطريقة الدفع. بعد استلام المبلغ والتحقق منه، يفعّل المشرف الاشتراك من النظام.
              </p>
              <a href={SUPPORT.whatsappUrl} target="_blank" rel="noreferrer" className="inline-block mt-2 text-sm font-bold text-accent-700 dark:text-accent-300">تواصل مع الدعم على واتساب: {SUPPORT.phone}</a>
            </div>
            <button
              type="button"
              onClick={() => openManual(null)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-accent-200 dark:border-accent-500/30 text-accent-700 dark:text-accent-300 font-bold hover:bg-accent-50 dark:hover:bg-accent-500/10 transition-all shrink-0"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              إرسال طلب الدفع اليدوي
            </button>
          </div>
        ) : (
          <form onSubmit={submitManual} className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">طلب دفع يدوي</h3>
              <button
                type="button"
                onClick={() => setShowManual(false)}
                className="text-sm font-bold text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                إلغاء
              </button>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
              املأ المعلومات أدناه ليصل طلبك إلى الدعم. لا ترسل رقم البطاقة أو رمز التحقق؛ أكمل الدفع فقط بالطريقة التي يؤكدها لك الدعم.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-600 dark:text-gray-300 mb-1.5">الاسم</label>
                <input
                  type="text"
                  value={manualForm.name}
                  onChange={(e) => setManualForm({ ...manualForm, name: e.target.value })}
                  placeholder="الاسم الكامل"
                  className="input w-full"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-600 dark:text-gray-300 mb-1.5">رقم الهاتف</label>
                <input
                  type="tel"
                  value={manualForm.phone}
                  onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })}
                  placeholder="07XXXXXXXXX"
                  dir="ltr"
                  className="input w-full text-right"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-600 dark:text-gray-300 mb-1.5">الباقة المطلوبة</label>
                <select
                  value={manualPlanId}
                  onChange={(e) => setManualPlanId(e.target.value)}
                  className="select w-full"
                  required
                >
                  <option value="">اختر الباقة</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-600 dark:text-gray-300 mb-1.5">فترة الفوترة</label>
                <div className="inline-flex items-center rounded-full bg-brand-900 dark:bg-brand-950 p-1">
                  <button type="button" onClick={() => setManualBilling('monthly')} className={`px-4 py-1.5 rounded-full text-sm font-bold ${manualBilling === 'monthly' ? 'bg-accent-600 text-white' : 'text-brand-200'}`}>شهري</button>
                  <button type="button" onClick={() => setManualBilling('yearly')} className={`px-4 py-1.5 rounded-full text-sm font-bold ${manualBilling === 'yearly' ? 'bg-accent-600 text-white' : 'text-brand-200'}`}>سنوي</button>
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500 font-semibold mt-1.5">
                  {manualBilling === 'yearly' ? 'خصم 20٪ سنوياً' : 'فترة شهرية'}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-600 dark:text-gray-300 mb-1.5">المبلغ</label>
              {(() => {
                const plan = plans.find((p) => String(p.id) === String(manualPlanId))
                return (
                  <div className="input w-full flex items-center justify-between">
                    <span className="text-gray-400 text-sm font-semibold">سيتم التأكد منه عند التواصل</span>
                    <span className="font-black text-accent-700 dark:text-accent-300">
                      {plan ? (manualBilling === 'yearly' ? fmtNum(yearlyTotalIqd(plan)) : fmtNum(monthlyIqd(plan))) : '—'} {currency}
                    </span>
                  </div>
                )
              })()}
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-600 dark:text-gray-300 mb-1.5">ملاحظات (اختياري)</label>
              <textarea
                value={manualForm.notes}
                onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                rows={2}
                placeholder="أي تفاصيل إضافية تود إضافتها"
                className="input w-full"
              />
            </div>

            <button
              type="submit"
              disabled={sendingManual || !manualPlanId}
              className="w-full px-6 py-3.5 bg-accent-600 hover:bg-accent-700 text-white rounded-xl font-black transition-all shadow-lg shadow-accent-600/25 active:scale-[0.98] disabled:opacity-60"
            >
              {sendingManual ? 'جارٍ إرسال الطلب...' : 'إرسال طلب الاشتراك'}
            </button>
          </form>
        )}
      </section>

      {/* ===== Checkout review modal ===== */}
      {reviewPlan && (
        <div className="fixed inset-0 z-[60] bg-brand-950/70 backdrop-blur-sm flex items-center justify-center px-4 py-6 overflow-y-auto">
          <div className="relative bg-white dark:bg-brand-900 rounded-3xl shadow-elevated w-full max-w-md my-auto">
            {/* Accent top bar */}
            <div className="h-1.5 rounded-t-3xl bg-gradient-to-l from-accent-500 to-accent-700" />

            <div className="p-6 sm:p-7">
              <div className="flex items-start justify-between mb-1">
                <h3 className="text-2xl font-black text-gray-900 dark:text-white">مراجعة الاشتراك</h3>
                <button
                  type="button"
                  onClick={closeReview}
                  disabled={redirecting}
                  className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-brand-800 transition-colors disabled:opacity-40"
                  aria-label="إغلاق"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium mb-6">
                راجع تفاصيل باقتك قبل إتمام الدفع.
              </p>

              {/* Summary rows */}
              <div className="space-y-0 divide-y divide-gray-100 dark:divide-brand-800 border border-gray-100 dark:border-brand-800 rounded-2xl overflow-hidden mb-6">
                <div className="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-brand-950">
                  <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">الخطة</span>
                  <span className="font-black text-gray-900 dark:text-white">{reviewPlan.name}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">الفترة</span>
                  <span className="font-black text-gray-900 dark:text-white">{billing === 'yearly' ? 'سنوي' : 'شهري'}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">مدة الاشتراك</span>
                  <span className="font-black text-gray-900 dark:text-white">
                    {billing === 'yearly' ? '12 شهر' : `${reviewPlan.duration_days || 30} يوم`}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">السعر</span>
                  <span className="font-black text-gray-900 dark:text-white">{fmtNum(originalIqd(reviewPlan))} {currency}</span>
                </div>
                {billing === 'yearly' && savingPct(reviewPlan) > 0 && (
                  <div className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">خصم الاشتراك السنوي</span>
                    <span className="font-black text-success-600 dark:text-success-300">{savingPct(reviewPlan)}٪</span>
                  </div>
                )}
                <div className="flex items-center justify-between px-4 py-4 bg-accent-50 dark:bg-accent-500/10">
                  <span className="text-sm font-black text-accent-700 dark:text-accent-300">الإجمالي</span>
                  <span className="text-xl font-black text-accent-700 dark:text-accent-300">{fmtNum(finalIqd(reviewPlan))} {currency}</span>
                </div>
              </div>

              {billing === 'yearly' && savingPct(reviewPlan) > 0 && (
                <p className="mb-4 text-center text-sm font-bold text-success-600 dark:text-success-300">
                  أنت توفر {fmtNum(originalYearlyIqd(reviewPlan) - yearlyTotalIqd(reviewPlan))} {currency} سنوياً
                </p>
              )}

              <button
                type="button"
                onClick={confirmCheckout}
                disabled={redirecting}
                className="w-full px-6 py-4 bg-accent-600 hover:bg-accent-700 text-white rounded-xl text-base font-black transition-all shadow-lg shadow-accent-600/25 active:scale-[0.98] disabled:opacity-60"
              >
                {redirecting ? 'جارٍ التوجيه إلى الدفع...' : 'الدفع والاشتراك الآن'}
              </button>

              <button
                type="button"
                disabled={redirecting}
                onClick={() => { setReviewPlan(null); openManual(reviewPlan) }}
                className="mt-2 w-full px-6 py-3 rounded-xl border border-accent-200 dark:border-accent-500/30 text-accent-700 dark:text-accent-300 font-bold hover:bg-accent-50 dark:hover:bg-accent-500/10 transition-all disabled:opacity-60"
              >
                استخدام الدفع اليدوي
              </button>

              <p className="mt-3 text-center text-xs text-gray-400 dark:text-gray-500 font-semibold flex items-center justify-center gap-1.5">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                دفع آمن ومؤكَّد من الخادم. لن يُفعَّل اشتراكك إلا بعد التحقق من نجاح الدفع.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ===== Redirecting to payment overlay ===== */}
      {redirecting && (
        <div className="fixed inset-0 z-[70] bg-brand-950/85 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="bg-white dark:bg-brand-900 rounded-3xl shadow-elevated p-8 max-w-sm w-full text-center space-y-4">
            <div className="w-16 h-16 border-4 border-accent-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <h3 className="text-xl font-black text-gray-900 dark:text-white">جارٍ التوجيه إلى الدفع</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
              يتم الآن إنشاء طلب الدفع الآمن. سيتم تحويلك إلى بوابة الدفع لإتمام العملية وفعّل اشتراكك.
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-500 font-semibold">
              لا تحدّث الصفحة أو تغلقها أثناء عملية الدفع
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default SubscriptionPage
