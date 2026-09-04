import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../../axios'
import { useToast } from './ToastContext'
import { StatusBadge, Pagination, TableSkeleton, ErrorState, EmptyState, ConfirmModal, formatDate } from './AdminUi'

const FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'active', label: 'نشط' },
  { key: 'expiring_soon', label: 'ينتهي قريبًا' },
  { key: 'expired', label: 'منتهي' },
  { key: 'suspended', label: 'موقوف' },
  { key: 'cancelled', label: 'ملغي' },
]

export default function AdminSubscriptions({ capabilities }) {
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [actionTarget, setActionTarget] = useState(null)
  const [action, setAction] = useState('')
  const [acting, setActing] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const canManage = capabilities?.manage_users

  const load = useCallback(async (p = 1, flt = filter) => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/subscriptions', { params: { page: p, per_page: 15, filter: flt === 'all' ? undefined : flt } })
      setRows(data.data)
      setPage(data.current_page)
      setLastPage(data.last_page)
      setTotal(data.total)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل الاشتراكات')
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    const f = searchParams.get('filter')
    if (f && FILTERS.some((x) => x.key === f)) setFilter(f)
  }, [searchParams])

  useEffect(() => { load(1, filter) }, [filter]) // eslint-disable-line

  const confirmAction = async () => {
    setActing(true)
    try {
      const { data } = await api.post(`/admin/manage/subscriptions/${actionTarget.id}/action`, { action })
      toast.success(data.message || 'تم تنفيذ العملية')
      setActionTarget(null)
      setAction('')
      load(page, filter)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تنفيذ العملية')
    } finally {
      setActing(false)
    }
  }

  const openAction = (sub, a) => { setActionTarget(sub); setAction(a) }

  const nextAllowed = (sub) => {
    const st = (sub.computed?.status || sub.status)
    if (st === 'active') return { action: 'suspend', label: 'إيقاف' }
    if (st === 'suspended') return { action: 'reactivate', label: 'إعادة تفعيل' }
    if (st === 'expired' || st === 'cancelled' || st === 'expiring_soon') return { action: 'activate', label: 'تفعيل' }
    return null
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">الاشتراكات</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">إدارة اشتراكات المنصة</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)} className={`badge cursor-pointer ${filter === f.key ? 'badge-accent' : 'badge-neutral'}`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-4"><TableSkeleton rows={5} cols={6} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(page, filter)} />
          ) : rows.length === 0 ? (
            <EmptyState title="لا توجد اشتراكات" />
          ) : (
            <table className="table w-full">
              <thead>
                <tr><th>المستخدم</th><th>الباقة</th><th>الحالة</th><th>المتبقي</th><th>تاريخ الانتهاء</th><th>إجراءات</th></tr>
              </thead>
              <tbody>
                {rows.map((sub) => {
                  const st = sub.computed?.status || sub.status
                  const na = canManage ? nextAllowed(sub) : null
                  return (
                    <tr key={sub.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                      <td>
                        <button onClick={() => navigate(`/admin/users/${sub.user_id}`)} className="text-sm font-bold text-accent-700 dark:text-accent-300 hover:underline truncate">
                          {sub.user?.name}
                        </button>
                      </td>
                      <td className="text-sm font-semibold text-gray-800 dark:text-gray-100">{sub.plan?.name}</td>
                      <td><StatusBadge status={st} /></td>
                      <td className="text-sm text-gray-600 dark:text-gray-300">{sub.computed?.days_remaining ?? '—'} يوم</td>
                      <td className="text-sm text-gray-500 whitespace-nowrap">{formatDate(sub.ends_at)}</td>
                      <td>
                        {na && (
                          <button onClick={() => openAction(sub, na.action)} className="btn-outline btn-sm">
                            {na.label}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="p-4 border-t border-gray-100 dark:border-gray-700">
          <Pagination page={page} lastPage={lastPage} total={total} onChange={(p) => load(p, filter)} />
        </div>
      </div>

      <ConfirmModal
        open={!!actionTarget}
        onClose={() => { setActionTarget(null); setAction('') }}
        onConfirm={confirmAction}
        title="تأكيد العملية"
        message={`هل أنت متأكد من تنفيذ العملية على اشتراك ${actionTarget?.user?.name}؟`}
        confirmLabel="نعم، تنفيذ"
        danger={action === 'suspend'}
        loading={acting}
      />
    </div>
  )
}
