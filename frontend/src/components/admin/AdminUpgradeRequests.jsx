import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'
import { TableSkeleton, ErrorState, EmptyState, ConfirmModal, formatDateTime } from './AdminUi'

const STATUS = [
  { key: '', label: 'الكل' },
  { key: 'pending', label: 'قيد الانتظار' },
  { key: 'accepted', label: 'مقبول' },
  { key: 'declined', label: 'مرفوض' },
]

export default function AdminUpgradeRequests({ capabilities }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [target, setTarget] = useState(null)
  const [action, setAction] = useState('')
  const [acting, setActing] = useState(false)
  const toast = useToast()
  const canManage = capabilities?.manage_upgrades

  const load = useCallback(async (st = status) => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/upgrade-requests', { params: st ? { status: st } : {} })
      setRows(data.data || data)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل الطلبات')
    } finally { setLoading(false) }
  }, [status])

  useEffect(() => { load(status) }, [load]) // eslint-disable-line

  const doAction = async () => {
    setActing(true)
    try {
      const { data } = await api.post(`/admin/manage/upgrade-requests/${target.id}/${action === 'approved' || action === 'approve' ? 'approve' : 'reject'}`)
      toast.success(data.message || 'تم تنفيذ العملية')
      setTarget(null)
      setAction('')
      load(status)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تنفيذ العملية')
    } finally { setActing(false) }
  }

  const openAction = (r, a) => { setTarget(r); setAction(a) }

  const stBadge = (st) =>
    st === 'pending' ? 'badge-warning' : st === 'accepted' ? 'badge-success' : st === 'declined' ? 'badge-danger' : 'badge-neutral'

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">طلبات الترقية</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">مراجعة طلبات ترقية المستخدمين</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS.map((s) => (
          <button key={s.key || 'all'} onClick={() => setStatus(s.key)} className={`badge cursor-pointer ${status === s.key ? 'badge-accent' : 'badge-neutral'}`}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="card">
        {loading ? (
          <div className="p-4"><TableSkeleton rows={4} cols={5} /></div>
        ) : error ? (
          <ErrorState message={error} onRetry={() => load(status)} />
        ) : rows.length === 0 ? (
          <EmptyState title="لا توجد طلبات ترقية" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr><th>المستخدم</th><th>الباقة المطلوبة</th><th>الحالة</th><th>التاريخ</th><th>إجراءات</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td>
                      <p className="text-sm font-bold text-gray-800 dark:text-gray-100">{r.user?.name}</p>
                      <p className="text-xs text-gray-400 truncate" dir="ltr">{r.user?.email}</p>
                    </td>
                    <td>
                      <span className="badge-info">{r.plan}</span>
                    </td>
                    <td><span className={stBadge(r.status)}>{r.status}</span></td>
                    <td className="text-sm text-gray-500 whitespace-nowrap">{formatDateTime(r.created_at)}</td>
                    <td>
                      {canManage && r.status === 'pending' && (
                        <div className="flex gap-2">
                          <button onClick={() => openAction(r, 'approve')} className="btn-success btn-sm">موافقة</button>
                          <button onClick={() => openAction(r, 'reject')} className="btn-danger btn-sm">رفض</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!target}
        onClose={() => { setTarget(null); setAction('') }}
        onConfirm={doAction}
        title={action === 'approve' ? 'الموافقة على الترقية' : 'رفض الترقية'}
        message={`تأكيد ${action === 'approve' ? 'الموافقة على' : 'رفض'} ترقية ${target?.user?.name} إلى باقة ${target?.plan}؟ سيتم تفعيل الباقة فورًا عند الموافقة.`}
        danger={action !== 'approve'}
        confirmLabel={action === 'approve' ? 'موافقة' : 'رفض'}
        loading={acting}
      />
    </div>
  )
}
