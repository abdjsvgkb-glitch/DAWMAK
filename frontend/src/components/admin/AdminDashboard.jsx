import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../axios'
import { EmptyState, ErrorState, Skeleton, formatDateTime } from './AdminUi'

export default function AdminDashboard({ capabilities = {} }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data: response } = await api.get('/admin/dashboard')
      setData(response)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل لوحة التحكم')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  if (loading) {
    return <div className="space-y-4"><div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-56" /></div>
  }
  if (error) return <ErrorState message={error} onRetry={load} />

  const stats = data.stats
  const metrics = [
    { label: 'الحسابات', value: stats.total_users, detail: `${stats.pharmacies} صيدلية · ${stats.drug_stores} مذخر`, href: '/admin/users' },
    { label: 'اشتراكات فعالة', value: stats.active_subscriptions, detail: `${stats.expired_subscriptions} منتهية`, href: capabilities.view_subscriptions ? '/admin/subscriptions?filter=active' : null },
    { label: 'تنتهي خلال أسبوع', value: data.expiring_subscriptions.length, detail: 'حسابات تحتاج متابعة', href: null },
    ...(capabilities.view_payments ? [{ label: 'إيراد هذا الشهر', value: `${Number(stats.monthly_revenue || 0).toLocaleString('ar-IQ')} د.ع`, detail: `${stats.pending_payments} طلب دفع ينتظر المراجعة`, href: '/admin/payments' }] : []),
    ...(capabilities.view_upgrade_requests ? [{ label: 'طلبات ترقية معلقة', value: stats.pending_upgrades, detail: 'تحتاج قرار الإدارة', href: '/admin/upgrade-requests' }] : []),
  ]

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">نظرة عامة</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">الحسابات والطلبات التي تحتاج متابعة</p>
        </div>
        <button onClick={load} className="btn-outline btn-sm" type="button">تحديث البيانات</button>
      </header>

      <section aria-label="ملخص المنصة" className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {metrics.map((metric) => (
          <button key={metric.label} type="button" disabled={!metric.href} onClick={() => metric.href && navigate(metric.href)} className={`text-right rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-4 ${metric.href ? 'hover:border-emerald-500/60 hover:shadow-sm transition' : 'cursor-default'}`}>
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{metric.label}</span>
            <span className="block mt-2 text-2xl leading-none font-black text-gray-900 dark:text-white">{metric.value}</span>
            <span className="block mt-2 text-xs text-gray-500 dark:text-gray-400">{metric.detail}</span>
          </button>
        ))}
      </section>

      <section className="grid xl:grid-cols-2 gap-4">
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 md:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white">اشتراكات قريبة من الانتهاء</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">خلال الأيام السبعة القادمة</p>
            </div>
            {capabilities.view_subscriptions && <button type="button" onClick={() => navigate('/admin/subscriptions?filter=expiring_soon')} className="text-xs font-bold text-emerald-700 dark:text-emerald-400">عرض القائمة</button>}
          </div>
          {data.expiring_subscriptions.length === 0 ? <EmptyState title="ماكو اشتراكات تنتهي قريباً" /> : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {data.expiring_subscriptions.slice(0, 6).map((item) => (
                <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">{item.user_name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{item.plan_name}</p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 px-2.5 py-1 rounded-full">باقي {item.days_remaining} يوم</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 md:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white">رسائل وتنبيهات الإدارة</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">حسابات جديدة وطلبات تحتاج إجراء</p>
            </div>
            <button type="button" onClick={() => navigate('/admin/notifications')} className="text-xs font-bold text-emerald-700 dark:text-emerald-400">فتح الوارد</button>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-6">تابع الطلبات الواردة وحالة تنبيهات البريد من مركز الإشعارات. كل حدث مرتبط بالحساب المعني حتى تقدر توصل له بسرعة.</p>
          {capabilities.view_upgrade_requests && data.pending_upgrade_requests.length > 0 && (
            <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
              {data.pending_upgrade_requests.slice(0, 4).map((request) => (
                <li key={request.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold truncate">{request.user_name} · {request.requested_plan}</span>
                  <button type="button" onClick={() => navigate('/admin/upgrade-requests')} className="text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">مراجعة</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {capabilities.view_audit_log && (
        <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 md:p-5">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 className="font-bold text-gray-900 dark:text-white">آخر تغييرات الإدارة</h2>
            <button type="button" onClick={() => navigate('/admin/audit-log')} className="text-xs font-bold text-emerald-700 dark:text-emerald-400">السجل الكامل</button>
          </div>
          {data.recent_activity.length === 0 ? <EmptyState title="ماكو تغييرات مسجلة بعد" /> : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {data.recent_activity.slice(0, 6).map((event) => (
                <li key={event.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{event.action}<span className="text-gray-400 font-normal"> · {event.target_label}</span></p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{event.actor_name}</p>
                  </div>
                  <time className="text-xs text-gray-400 shrink-0">{formatDateTime(event.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
