import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../../axios'
import { StatCard, Skeleton, EmptyState, ErrorState, RoleBadge, StatusBadge, formatDate } from './AdminUi'

function MiniBarChart({ labels, data, color = 'bg-emerald-500' }) {
  const max = Math.max(...data, 1)
  return (
    <div className="flex items-end justify-between gap-1.5 h-36 mt-4">
      {data.map((v, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
          <span className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold">{v > 0 ? Math.round(v) : ''}</span>
          <div
            className={`w-full rounded-t-md ${color} ${v === 0 ? 'bg-gray-200 dark:bg-gray-700' : ''}`}
            style={{ height: `${Math.max((v / max) * 100, v > 0 ? 8 : 3)}%` }}
          />
        </div>
      ))}
    </div>
  )
}

export default function AdminDashboard({ role, capabilities }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const tab = searchParams.get('tab') || ''

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data: d } = await api.get('/admin/dashboard')
      setData(d)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل لوحة التحكم')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  if (loading || error) {
    return (
      <div className="space-y-4">
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-24" />
              ))}
            </div>
            <Skeleton className="h-64" />
          </>
        )}
      </div>
    )
  }

  const s = data.stats

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">لوحة التحكم</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">نظرة عامة على المنصة وإدارة الاشتراكات</p>
        </div>
        <button onClick={load} className="btn-outline btn-md">
          <svg className="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M3.983 8.235a8.25 8.25 0 0013.803-3.7m0 0h4.992m-4.993-3.183l-3.183 3.183M5.602 15.913l-2.617 2.617M20.4 15.4l1.5 1.5" />
          </svg>
          تحديث
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="إجمالي المستخدمين"
          value={s.total_users}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" /></svg>}
          color="navy"
          onClick={() => navigate('/admin/users')}
          loading={loading}
        />
        <StatCard
          label="صيدليات"
          value={s.pharmacies}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg>}
          color="emerald"
          onClick={() => navigate('/admin/users?filter=pharmacy')}
        />
        <StatCard
          label="مذاخر"
          value={s.drug_stores}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0l-3-3m3 3l3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" /></svg>}
          color="accent"
          onClick={() => navigate('/admin/users?filter=drug_store')}
        />
        <StatCard
          label="مجهزون"
          value={s.suppliers}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" /></svg>}
          color="warning"
          onClick={() => navigate('/admin/users?filter=supplier')}
        />
        <StatCard
          label="اشتراكات نشطة"
          value={s.active_subscriptions}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          color="success"
          onClick={() => navigate('/admin/subscriptions?filter=active')}
        />
        <StatCard
          label="اشتراكات منتهية"
          value={s.expired_subscriptions}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 0a.75.75 0 100 1.5.75.75 0 000-1.5zM12 6.75a.75.75 0 010 0M12 12v1.5M12 15.75v4.5M6.75 21a2.25 2.25 0 002.25 2.25h6A2.25 2.25 0 0017.25 21v-4.5H6.75V21zM6.75 4.5h10.5v12.75H6.75V4.5zM8.25 21h7.5" /></svg>}
          color="danger"
          onClick={() => navigate('/admin/subscriptions?filter=expired')}
        />
        <StatCard
          label="إيرادات الشهر"
          value={`${s.monthly_revenue.toLocaleString('en-US')} $`}
          sub={`سنويًا: ${s.yearly_revenue.toLocaleString('en-US')} $`}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" /></svg>}
          color="info"
          onClick={() => navigate('/admin/payments')}
        />
        <StatCard
          label="طلبات ترقية معلقة"
          value={s.pending_upgrades}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8m0 0v5m0-5h-5" /></svg>}
          color="warning"
          onClick={() => navigate('/admin/upgrade-requests')}
        />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card card-pad">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900 dark:text-white">الإيرادات (آخر 12 شهرًا)</h3>
            <span className="badge-success">الكل</span>
          </div>
          <MiniBarChart labels={data.revenue_chart.labels} data={data.revenue_chart.data} color="bg-emerald-500" />
          <div className="flex justify-between mt-2 text-[10px] text-gray-400">
            {data.revenue_chart.labels.map((l, i) => (i % 2 === 0 ? <span key={i} className="truncate min-w-0">{l}</span> : <span key={i} />))}
          </div>
        </div>
        <div className="card card-pad">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900 dark:text-white">الاشتراكات الجديدة</h3>
            <span className="badge-info">الكل</span>
          </div>
          <MiniBarChart labels={data.subscriptions_chart.labels} data={data.subscriptions_chart.data} color="bg-accent-500" />
          <div className="flex justify-between mt-2 text-[10px] text-gray-400">
            {data.subscriptions_chart.labels.map((l, i) => (i % 2 === 0 ? <span key={i} className="truncate min-w-0">{l}</span> : <span key={i} />))}
          </div>
        </div>
      </div>

      {/* Drill-down lists */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-gray-900 dark:text-white">اشتراكات تنتهي خلال 7 أيام</h3>
            <button onClick={() => navigate('/admin/subscriptions?filter=expiring_soon')} className="text-accent-600 dark:text-accent-400 text-xs font-bold hover:underline">
              عرض الكل
            </button>
          </div>
          {data.expiring_subscriptions.length === 0 ? (
            <EmptyState title="لا توجد اشتراكات تنتهي قريبًا" />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {data.expiring_subscriptions.map((e) => (
                <li key={e.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">{e.user_name}</p>
                    <p className="text-xs text-gray-400 truncate">{e.plan_name}</p>
                  </div>
                  <span className="badge-danger shrink-0">{e.days_remaining} يوم</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-gray-900 dark:text-white">طلبات ترقية حديثة</h3>
            <button onClick={() => navigate('/admin/upgrade-requests')} className="text-accent-600 dark:text-accent-400 text-xs font-bold hover:underline">
              عرض الكل
            </button>
          </div>
          {data.pending_upgrade_requests.length === 0 ? (
            <EmptyState title="لا توجد طلبات ترقية معلقة" />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {data.pending_upgrade_requests.map((r) => (
                <li key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">{r.user_name}</p>
                    <p className="text-xs text-gray-400 truncate">{r.plan}</p>
                  </div>
                  <span className="badge-warning shrink-0">قيد الانتظار</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Recent activity */}
      <div className="card card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-gray-900 dark:text-white">النشاط الأخير</h3>
          <button onClick={() => navigate('/admin/audit-log')} className="text-accent-600 dark:text-accent-400 text-xs font-bold hover:underline">
            السجل الكامل
          </button>
        </div>
        {data.recent_activity.length === 0 ? (
          <EmptyState title="لا يوجد نشاط بعد" />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {data.recent_activity.slice(0, 8).map((a) => (
              <li key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                    {a.action} <span className="text-gray-400 font-normal">— {a.target_label}</span>
                  </p>
                  <p className="text-xs text-gray-400">{a.actor_name}</p>
                </div>
                <span className="text-xs text-gray-400 shrink-0">{formatDate(a.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
