import { Link } from 'react-router-dom'

const DASHBOARD_BY_ROLE = {
  pharmacy: '/dashboard',
  drug_store: '/dashboard',
  cashier: '/pos',
  supplier: '/supplier/orders',
  worker: '/worker/tasks',
  captain: '/captain',
  store: '/marketplace',
}

const CONTENT = {
  success: {
    icon: (
      <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
      </svg>
    ),
    ring: 'bg-success-500',
    ringBg: 'bg-success-50 dark:bg-success-500/10 border-success-200 dark:border-success-500/25',
    title: 'تم استلام دفعتك وتفعيل اشتراكك بنجاح.',
    sub: 'نشكرك على ثقتك. اشتراكك نشط ويمكنك البدء بالاستخدام فوراً.',
  },
  pending: {
    icon: (
      <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    ring: 'bg-amber-500',
    ringBg: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25',
    title: 'دفعتك قيد التحقق، سنقوم بتحديث حالة الاشتراك تلقائياً.',
    sub: 'قد يستغرق التحقق من الدفع بضع دقائق. ستصلك إشعار بمجرد اكتماله.',
  },
  failed: {
    icon: (
      <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    ring: 'bg-red-500',
    ringBg: 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/25',
    title: 'لم تكتمل عملية الدفع.',
    sub: 'يمكنك المحاولة مرة أخرى أو اختيار الدفع اليدوي وسنعاود التواصل معك.',
  },
  cancelled: {
    icon: (
      <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    ring: 'bg-gray-400',
    ringBg: 'bg-gray-50 dark:bg-gray-700/30 border-gray-200 dark:border-gray-600',
    title: 'تم إلغاء عملية الدفع.',
    sub: 'لم يتم خصم أي مبلغ. اشتراكك الحالي لم يتأثر، ويمكنك إعادة المحاولة في أي وقت.',
  },
}

function PaymentResult({ outcome, user }) {
  const c = CONTENT[outcome] || CONTENT.failed
  const role = String(user?.role || '').trim().toLowerCase()
  const dashboardPath = DASHBOARD_BY_ROLE[role] || '/dashboard'

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-10">
      <div className={`w-full max-w-md rounded-3xl border p-8 text-center shadow-soft ${c.ringBg}`}>
        <div className={`w-20 h-20 rounded-full ${c.ring} flex items-center justify-center mx-auto mb-5 shadow-lg`}>
          {c.icon}
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white leading-relaxed">{c.title}</h1>
        <p className="text-sm sm:text-base text-gray-500 dark:text-gray-400 font-medium mt-2 leading-relaxed">{c.sub}</p>
        <div className="mt-7 flex flex-col sm:flex-row gap-3 items-center justify-center">
          <Link
            to={dashboardPath}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-accent-600 hover:bg-accent-700 text-white rounded-xl font-black transition-all shadow-lg shadow-accent-600/25 active:scale-[0.98]"
          >
            الانتقال إلى لوحة التحكم
          </Link>
          <Link
            to="/subscription"
            className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3 rounded-xl border border-accent-200 dark:border-accent-500/30 text-accent-700 dark:text-accent-300 font-bold hover:bg-accent-50 dark:hover:bg-accent-500/10 transition-all"
          >
            صفحة الاشتراك
          </Link>
        </div>
      </div>
    </div>
  )
}

export default PaymentResult
