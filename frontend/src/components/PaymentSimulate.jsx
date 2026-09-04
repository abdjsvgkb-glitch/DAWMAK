import { useEffect, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import axios from '../axios.js'

const fmtNum = (n) => Number(n || 0).toLocaleString('en-US')
const currency = 'د.ع'

/**
 * Sandbox/development payment simulation page, rendered INSIDE the DAWMAK SPA.
 * Used only when ZainCash credentials are not configured (dev/sandbox mode).
 * The customer confirms the simulated payment here; we call the backend verify
 * endpoint via AJAX and then navigate to the success page — the browser never
 * leaves the frontend. This simulation is never reachable in production
 * because the backend refuses simulate when a live provider is configured.
 */
function PaymentSimulate({ user }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [payment, setPayment] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    let active = true
    axios
      .get(`/payment/status/${id}`)
      .then((res) => {
        if (!active) return
        setPayment(res.data)
      })
      .catch(() => {
        if (active) setError('تعذر تحميل تفاصيل الدفع.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id])

  const confirmPayment = async () => {
    setConfirming(true)
    setError(null)
    try {
      const res = await axios.get(`/payment/simulate/${id}`)
      const status = res.data?.status
      navigate(`/subscription/payment/${status === 'success' ? 'success' : status === 'failed' ? 'failed' : 'pending'}`, { replace: true })
    } catch (err) {
      setError('تعذر تأكيد الدفع التجريبي في هذا الوقت.')
      setConfirming(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-gray-500 dark:text-gray-400 font-semibold">
        جارٍ تحميل تفاصيل الدفع...
      </div>
    )
  }

  if (error && !payment) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="text-center">
          <p className="text-red-600 dark:text-red-300 font-bold mb-4">{error}</p>
          <Link to="/subscription" className="btn btn-primary btn-md">العودة إلى الاشتراك</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-gray-200 dark:border-brand-800 bg-white dark:bg-brand-900 p-8 text-center shadow-soft">
        <div className="w-16 h-16 rounded-2xl bg-accent-600 flex items-center justify-center mx-auto mb-5">
          <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
          </svg>
        </div>

        <h1 className="text-2xl font-black text-gray-900 dark:text-white">وضع تجريبي للدفع</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 font-medium mt-2 leading-relaxed">
          أنت في بيئة تطوير/تجريب — لا يتم خصم أي مبلغ حقيقي. هذه الصفحة متاحة فقط في وضع التطوير.
        </p>

        <div className="mt-6 space-y-3 rounded-2xl border border-gray-100 dark:border-brand-800 divide-y divide-gray-100 dark:divide-brand-800 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-brand-950">
            <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">الباقة</span>
            <span className="font-black text-gray-900 dark:text-white">{payment?.plan_name || '—'}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">رقم الطلب</span>
            <span className="font-black text-gray-900 dark:text-white" dir="ltr">#{id}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">حالة الدفع</span>
            <span className="font-black text-gray-900 dark:text-white">{payment?.status === 'paid' ? 'مدفوع' : payment?.status === 'failed' ? 'فشل' : payment?.status === 'rejected' ? 'مرفوض' : 'قيد الانتظار'}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-gray-500 dark:text-gray-400 font-semibold">فترة الفوترة</span>
            <span className="font-black text-gray-900 dark:text-white">{payment?.billing === 'yearly' ? 'سنوي' : 'شهري'}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-4 bg-accent-50 dark:bg-accent-500/10">
            <span className="text-sm font-black text-accent-700 dark:text-accent-300">المبلغ</span>
            <span className="text-xl font-black text-accent-700 dark:text-accent-300">{fmtNum(payment?.amount)} {currency}</span>
          </div>
        </div>

        {error && (
          <p className="mt-4 text-sm font-bold text-red-600 dark:text-red-300">{error}</p>
        )}

        <button
          type="button"
          onClick={confirmPayment}
          disabled={confirming || payment?.status === 'paid'}
          className="mt-6 w-full px-6 py-4 bg-success-600 hover:bg-success-700 text-white rounded-xl text-base font-black transition-all shadow-lg shadow-success-600/25 active:scale-[0.98] disabled:opacity-60"
        >
          {confirming ? 'جارٍ تأكيد الدفع التجريبي...' : payment?.status === 'paid' ? 'تم الدفع مسبقاً' : 'تأكيد الدفع التجريبي'}
        </button>

        <Link to="/subscription" className="mt-4 inline-block text-sm font-bold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
          العودة إلى صفحة الاشتراك
        </Link>
      </div>
    </div>
  )
}

export default PaymentSimulate
