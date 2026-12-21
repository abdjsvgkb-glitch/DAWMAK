import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import api from '../../axios'
import { useToast } from './ToastContext'
import { RoleBadge, StatusBadge, Skeleton, ErrorState, Modal, ConfirmModal, formatDate, formatDateTime } from './AdminUi'

const TABS = [
  { key: 'overview', label: 'نظرة عامة' },
  { key: 'subscription', label: 'الاشتراك' },
  { key: 'payments', label: 'المدفوعات' },
  { key: 'orders', label: 'الطلبات' },
  { key: 'audit', label: 'السجل' },
]

export default function AdminUserDetails({ capabilities }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('overview')
  const [plans, setPlans] = useState([])
  const canManage = capabilities?.manage_users
  const canImpersonate = capabilities?.impersonate

  const [showExtend, setShowExtend] = useState(false)
  const [showPlan, setShowPlan] = useState(false)
  const [showSuspend, setShowSuspend] = useState(false)
  const [days, setDays] = useState(30)
  const [selectedPlan, setSelectedPlan] = useState('')
  const [acting, setActing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data: d } = await api.get(`/admin/manage/users/${id}`)
      setData(d)
      if (d.subscription?.plan) setSelectedPlan(String(d.subscription.plan.id))
      if (capabilities?.manage_users && plans.length === 0) {
        api.get('/admin/manage/plans').then((r) => setPlans(r.data)).catch(() => {})
      }
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل بيانات المستخدم')
    } finally {
      setLoading(false)
    }
  }, [id]) // eslint-disable-line

  useEffect(() => { load() }, [load])

  const doSuspend = async () => {
    setActing(true)
    try {
      const { data: d } = await api.post(`/admin/manage/users/${id}/suspend`)
      toast.success(d.message)
      setShowSuspend(false)
      load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذرت العملية')
    } finally { setActing(false) }
  }

  const doExtend = async () => {
    setActing(true)
    try {
      const { data: d } = await api.post(`/admin/manage/users/${id}/extend`, { days })
      toast.success(d.message)
      setShowExtend(false)
      load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تمديد الاشتراك')
    } finally { setActing(false) }
  }

  const doChangePlan = async () => {
    setActing(true)
    try {
      const { data: d } = await api.post(`/admin/manage/users/${id}/change-plan`, { plan_id: selectedPlan })
      toast.success(d.message)
      setShowPlan(false)
      load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تغيير الباقة')
    } finally { setActing(false) }
  }

  const doImpersonate = async () => {
    setActing(true)
    try {
      const { data: d } = await api.post(`/admin/manage/impersonate/${id}`)
      const currentToken = localStorage.getItem('token') || sessionStorage.getItem('token')
      const currentUser = localStorage.getItem('user') || sessionStorage.getItem('user')
      localStorage.setItem('dawmak_original_admin_token', currentToken || '')
      localStorage.setItem('dawmak_original_admin_user', currentUser || '')
      localStorage.setItem('dawmak_original_admin_id', String(d.impersonated_by?.id || ''))
      localStorage.setItem('dawmak_original_admin_name', d.impersonated_by?.name || '')
      localStorage.setItem('token', d.token)
      sessionStorage.setItem('token', d.token)
      localStorage.setItem('user', JSON.stringify(d.user))
      sessionStorage.setItem('user', JSON.stringify(d.user))
      localStorage.setItem('dawmak_impersonating', '1')
      localStorage.setItem('dawmak_impersonating_name', d.user.name)
      localStorage.setItem('dawmak_impersonating_id', String(id))
      localStorage.setItem('dawmak_impersonating_original', d.impersonated_by?.name || 'مشرف عام')
      window.dispatchEvent(new Event('dawmak-impersonation'))
      toast.success(`جارٍ التنقل إلى حساب ${d.user.name}...`)
      setTimeout(() => { window.location.href = '/dashboard' }, 400)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر التنقل إلى الحساب')
    } finally { setActing(false) }
  }

  if (loading || error) {
    return (
      <div className="space-y-4">
        {error
          ? <ErrorState message={error} onRetry={load} />
          : <Skeleton className="h-48" />}
      </div>
    )
  }

  const u = data.user
  const sub = data.subscription

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/admin/users')} className="btn-ghost btn-sm !px-2">
        → الرجوع للمستخدمين
      </button>

      <div className="card card-pad">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:flex sm:flex-wrap sm:gap-4">
          <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl bg-[#26765d] flex items-center justify-center text-white font-black text-2xl shrink-0">
            {u.name?.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <h1 className="min-w-0 max-w-full break-words text-lg sm:text-xl font-black leading-snug text-gray-900 dark:text-white">{u.name}</h1>
              <RoleBadge role={u.role} />
              <span className={u.is_suspended ? 'badge-danger' : 'badge-success'}>
                {u.is_suspended ? 'موقوف' : 'نشط'}
              </span>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 truncate" dir="ltr">{u.email}</p>
            {u.store_name && <p className="text-sm text-gray-500 dark:text-gray-400 truncate">🏪 {u.store_name}</p>}
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {canManage && !u.is_suspended && (
              <button onClick={() => setShowExtend(true)} className="btn-primary btn-sm">تمديد</button>
            )}
            {canManage && (
              <button onClick={() => setShowPlan(true)} className="btn-outline btn-sm">تغيير الباقة</button>
            )}
            {canManage && (
              <button onClick={() => setShowSuspend(true)} className={u.is_suspended ? 'btn-success btn-sm' : 'btn-danger btn-sm'}>
                {u.is_suspended ? 'إعادة تفعيل' : 'إيقاف الحساب'}
              </button>
            )}
            {canImpersonate && (
              <button onClick={doImpersonate} disabled={acting} className="btn-primary btn-sm">
                تنقل إلى الحساب
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        {TABS.filter((t) => {
          if (t.key === 'payments') return capabilities?.view_payments
          if (t.key === 'audit') return capabilities?.view_audit_log
          return true
        }).map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`badge cursor-pointer ${tab === t.key ? 'badge-accent' : 'badge-neutral'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="card card-pad">
        {tab === 'overview' && (
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h3 className="font-bold text-gray-900 dark:text-white mb-3">معلومات الحساب</h3>
              <dl className="space-y-2 text-sm">
                <InfoRow label="رقم الهاتف" value={u.phone} />
                <InfoRow label="اسم المتجر" value={u.store_name} />
                <InfoRow label="تاريخ الإنشاء" value={formatDateTime(u.created_at)} />
                <InfoRow label="آخر تسجيل دخول" value={formatDateTime(u.last_login)} />
                <InfoRow label="الباقة الحالية" value={sub?.plan?.name || 'بدون'} />
                <InfoRow label="تاريخ انتهاء الاشتراك" value={formatDate(sub?.ends_at)} />
                <InfoRow label="المتبقي" value={sub ? `${sub.days_remaining} يوم` : '—'} />
              </dl>
            </div>
            <div>
              <h3 className="font-bold text-gray-900 dark:text-white mb-3">نظرة سريعة</h3>
              <dl className="space-y-2 text-sm">
                <InfoRow label="المنتجات" value={data.orders_summary.products} />
                <InfoRow label="عروض السوق" value={data.orders_summary.marketplace_listings} />
                <InfoRow label="طلبات أرسلها" value={data.orders_summary.orders_placed} />
                <InfoRow label="طلبات استلمها" value={data.orders_summary.orders_received} />
                <InfoRow label="طلبات أُسندت له" value={data.orders_summary.orders_assigned} />
                <InfoRow label="المخازن والفروع" value={data.orders_summary.warehouses} />
                <InfoRow label="الموظفون" value={data.orders_summary.subordinates} />
                <InfoRow label="العملاء" value={data.orders_summary.clients} />
                <InfoRow label="آخر طلب" value={formatDateTime(data.orders_summary.last_order_at)} />
                <InfoRow label="آخر نشاط معروف" value={formatDateTime(data.orders_summary.last_activity_at)} />
              </dl>
              {capabilities?.view_payments && data.email_summary && (
                <div className="mt-5 rounded-xl border border-gray-100 dark:border-gray-700 p-4">
                  <h4 className="font-bold text-gray-800 dark:text-gray-100 mb-3">تنبيهات البريد لهذا الحساب</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <SummaryTile label="أحداث مسجلة" value={data.email_summary.events} cls="text-gray-800 dark:text-white" />
                    <SummaryTile label="أُرسلت" value={data.email_summary.sent} cls="text-success-600 dark:text-success-400" />
                    <SummaryTile label="بالانتظار" value={data.email_summary.queued} cls="text-warning-600 dark:text-warning-400" />
                    <SummaryTile label="فشل إرسالها" value={data.email_summary.failed} cls="text-danger-600 dark:text-danger-400" />
                  </div>
                  {data.email_summary.skipped > 0 && <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">{data.email_summary.skipped} تنبيه بقي داخل النظام لأن البريد غير مفعّل أو غير مهيأ.</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'subscription' && (
          sub ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="badge-accent">{sub.plan?.name}</span>
                <StatusBadge status={sub.computed_status} />
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  المتبقي: <b className="text-gray-900 dark:text-white">{sub.days_remaining} يوم</b>
                </span>
              </div>
              <dl className="grid md:grid-cols-2 gap-4 text-sm">
                <InfoRow label="تبدأ في" value={formatDate(sub.starts_at)} />
                <InfoRow label="تنتهي في" value={formatDate(sub.ends_at)} />
                <InfoRow label="السعر الشهري" value={sub.plan?.monthly_price ? `$${sub.plan.monthly_price}` : '—'} />
                <InfoRow label="حالة النظام" value={sub.status} />
              </dl>
              {canManage && sub.plan?.limits && (
                <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4">
                  <h4 className="font-bold text-sm text-gray-700 dark:text-gray-200 mb-2">حدود الباقة</h4>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                    <div><span className="text-gray-400">المنتجات:</span> <b>{sub.plan.limits.products ?? sub.plan.max_products ?? '∞'}</b></div>
                    <div><span className="text-gray-400">المستخدمون:</span> <b>{sub.plan.limits.users ?? sub.plan.max_users ?? '∞'}</b></div>
                    <div><span className="text-gray-400">الفروع:</span> <b>{sub.plan.limits.branches ?? sub.plan.max_branches ?? '∞'}</b></div>
                    <div><span className="text-gray-400">المتاجر:</span> <b>{sub.plan.limits.warehouses ?? sub.plan.max_warehouses ?? '∞'}</b></div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">لا يوجد اشتراك لهذا المستخدم.</p>
          )
        )}

        {tab === 'payments' && (
          data.payments.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">لا توجد مدفوعات.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead><tr><th>المبلغ</th><th>الطريقة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {data.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="font-bold">${p.amount}</td>
                      <td className="text-sm text-gray-600 dark:text-gray-300">{p.method}</td>
                      <td><StatusBadge status={p.status} map={{ pending: { label: 'قيد الانتظار', cls: 'badge-warning' }, paid: { label: 'مدفوع', cls: 'badge-success' }, rejected: { label: 'مرفوض', cls: 'badge-danger' }, refunded: { label: 'مسترجع', cls: 'badge-neutral' } }} /></td>
                      <td className="text-sm text-gray-500">{formatDateTime(p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'orders' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-center">
            <SummaryTile label="منتجات" value={data.orders_summary.products} cls="text-accent-600 dark:text-accent-400" />
            <SummaryTile label="عروض السوق" value={data.orders_summary.marketplace_listings} cls="text-success-600 dark:text-success-400" />
            <SummaryTile label="طلبات مرسلة" value={data.orders_summary.orders_placed} cls="text-info-600 dark:text-info-400" />
            <SummaryTile label="طلبات مستلمة" value={data.orders_summary.orders_received} cls="text-warning-600 dark:text-warning-400" />
            <SummaryTile label="طلبات للمجهز" value={data.orders_summary.orders_assigned} cls="text-accent-600 dark:text-accent-400" />
            <SummaryTile label="فروع ومخازن" value={data.orders_summary.warehouses} cls="text-success-600 dark:text-success-400" />
            <SummaryTile label="موظفون" value={data.orders_summary.subordinates} cls="text-info-600 dark:text-info-400" />
            <SummaryTile label="عملاء" value={data.orders_summary.clients} cls="text-info-600 dark:text-info-400" />
          </div>
        )}

        {tab === 'audit' && (
          data.audit_log.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">لا يوجد سجل لهذا المستخدم.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {data.audit_log.map((a, i) => (
                <li key={i} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{a.action} <span className="text-gray-400 font-normal">— {a.target_label}</span></p>
                    <p className="text-xs text-gray-400">{a.actor_name}</p>
                  </div>
                  <span className="text-xs text-gray-400 shrink-0">{formatDateTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )
        )}
      </div>

      {/* Extend modal */}
      <Modal open={showExtend} onClose={() => setShowExtend(false)} title={`تمديد اشتراك ${u.name}`}
        footer={<>
          <button onClick={() => setShowExtend(false)} className="btn-outline btn-md">إلغاء</button>
          <button onClick={doExtend} disabled={acting} className="btn-primary btn-md">{acting ? 'جارٍ...' : 'تمديد'}</button>
        </>}>
        <label className="label mb-1">عدد الأيام</label>
        <input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} className="input w-full" />
      </Modal>

      {/* Change plan modal */}
      <Modal open={showPlan} onClose={() => setShowPlan(false)} title={`تغيير باقة ${u.name}`}
        footer={<>
          <button onClick={() => setShowPlan(false)} className="btn-outline btn-md">إلغاء</button>
          <button onClick={doChangePlan} disabled={acting || !selectedPlan} className="btn-primary btn-md">{acting ? 'جارٍ...' : 'حفظ'}</button>
        </>}>
        {plans.length === 0 ? (
          <p className="text-sm text-gray-500">لا توجد باقات متاحة.</p>
        ) : (
          <select value={selectedPlan} onChange={(e) => setSelectedPlan(e.target.value)} className="select w-full">
            <option value="" disabled>اختر الباقة...</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name} — ${p.monthly_price ?? p.price ?? 0}</option>
            ))}
          </select>
        )}
      </Modal>

      <ConfirmModal
        open={showSuspend}
        onClose={() => setShowSuspend(false)}
        onConfirm={doSuspend}
        title={u.is_suspended ? 'إعادة تفعيل الحساب' : 'إيقاف الحساب'}
        message={u.is_suspended
          ? `سيتم السماح لـ ${u.name} بتسجيل الدخول مجددًا. متأكد؟`
          : `سيتم منع ${u.name} من تسجيل الدخول فورًا. متأكد؟`}
        danger={!u.is_suspended}
        confirmLabel={u.is_suspended ? 'تفعيل' : 'إيقاف'}
        loading={acting}
      />
    </div>
  )
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <span className="text-gray-500 dark:text-gray-400 shrink-0">{label}</span>
      <span className="font-semibold text-gray-800 dark:text-gray-100 text-left truncate" dir="auto">{value || '—'}</span>
    </div>
  )
}

function SummaryTile({ label, value, cls }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4">
      <p className={`text-2xl font-black ${cls}`}>{value}</p>
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{label}</p>
    </div>
  )
}
