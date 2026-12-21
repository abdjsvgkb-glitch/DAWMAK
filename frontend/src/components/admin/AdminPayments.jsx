import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'
import { Pagination, TableSkeleton, ErrorState, EmptyState, ConfirmModal, formatDateTime } from './AdminUi'

const STATUS = [
  { key: 'all', label: 'الكل' },
  { key: 'pending', label: 'قيد الانتظار' },
  { key: 'paid', label: 'مدفوع' },
  { key: 'rejected', label: 'مرفوض' },
  { key: 'refunded', label: 'مسترجع' },
]

const PAY_BADGE = {
  pending: 'badge-warning', paid: 'badge-success', rejected: 'badge-danger', refunded: 'badge-neutral',
}
const PAY_LABEL = { pending: 'بانتظار الدفع', paid: 'مدفوع', rejected: 'مرفوض', refunded: 'مسترجع' }

export default function AdminPayments({ capabilities }) {
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(() => new URLSearchParams(window.location.search).get('status') || 'all')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [decisionTarget, setDecisionTarget] = useState(null)
  const [decision, setDecision] = useState('')
  const [acting, setActing] = useState(false)
  const toast = useToast()
  const canManage = capabilities?.manage_payments

  const load = useCallback(async (p = 1) => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/payments', {
        params: { page: p, per_page: 15, status: status === 'all' ? undefined : status, search: search || undefined },
      })
      setRows(data.data)
      setPage(data.current_page)
      setLastPage(data.last_page)
      setTotal(data.total)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل المدفوعات')
    } finally {
      setLoading(false)
    }
  }, [status, search])

  useEffect(() => { load(1) }, [load]) // eslint-disable-line

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const doDecision = async () => {
    setActing(true)
    try {
      const { data } = await api.post(`/admin/manage/payments/${decisionTarget.id}/decision`, { action: decision })
      toast.success(data.message || 'تم تنفيذ القرار')
      setDecisionTarget(null)
      setDecision('')
      load(page)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تنفيذ القرار')
    } finally { setActing(false) }
  }

  const openDecision = (p, d) => { setDecisionTarget(p); setDecision(d) }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">المدفوعات</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">إدارة المدفوعات وطلبات الدفع اليدوي والاشتراكات</p>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {STATUS.map((s) => (
            <button key={s.key} onClick={() => setStatus(s.key)} className={`badge cursor-pointer ${status === s.key ? 'badge-accent' : 'badge-neutral'}`}>
              {s.label}
            </button>
          ))}
        </div>
        <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="بحث بالاسم أو البريد" className="input md:w-64" />
      </div>

      <div className="card">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-4"><TableSkeleton rows={5} cols={6} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(page)} />
          ) : rows.length === 0 ? (
            <EmptyState title="لا توجد مدفوعات" />
          ) : (
            <table className="table w-full">
              <thead>
                <tr><th>المستخدم</th><th>الباقة / الفترة</th><th>المبلغ</th><th>الطريقة</th><th>الحالة</th><th>التاريخ</th><th>إجراءات</th></tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td>
                      <p className="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">{p.user?.name}</p>
                      <p className="text-xs text-gray-400 truncate" dir="ltr">{p.user?.email}</p>
                      {p.user?.phone && <p className="text-xs text-gray-400 truncate" dir="ltr">{p.user.phone}</p>}
                    </td>
                    <td>
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{p.plan?.name || '—'}</p>
                      <p className="text-xs text-gray-400">{p.billing === 'yearly' ? 'سنوي' : p.billing === 'monthly' ? 'شهري' : ''}</p>
                      {(p.notes || '').split(' | ').filter(Boolean).slice(0, 2).map((n, i) => (
                        <p key={i} className="text-xs text-gray-400 truncate max-w-[180px]">{n}</p>
                      ))}
                    </td>
                    <td className="font-black text-accent-600 dark:text-accent-400">{Number(p.amount || 0).toLocaleString('en-US')} {p.currency === 'IQD' ? 'د.ع' : '$'}</td>
                    <td className="text-sm text-gray-600 dark:text-gray-300">
                      {p.method === 'manual' ? 'يدوي' : p.method === 'gateway' ? 'بوابة' : p.method}
                      {p.method === 'manual' && p.status === 'pending' && <span className="block text-xs text-amber-600 font-semibold mt-0.5">طلب دفع يدوي</span>}
                    </td>
                    <td><span className={PAY_BADGE[p.status] || 'badge-neutral'}>{PAY_LABEL[p.status] || p.status}</span></td>
                    <td className="text-sm text-gray-500 whitespace-nowrap">{formatDateTime(p.created_at)}</td>
                    <td>
                      {canManage && p.status === 'pending' && p.method === 'manual' && (
                        <div className="flex gap-2">
                          <button onClick={() => openDecision(p, 'approve')} className="btn-success btn-sm">موافقة</button>
                          <button onClick={() => openDecision(p, 'reject')} className="btn-danger btn-sm">رفض</button>
                        </div>
                      )}
                      {p.status === 'pending' && p.method === 'gateway' && <span className="text-xs text-gray-500">بانتظار تأكيد مزود الدفع</span>}
                      {p.status === 'paid' && <span className="text-xs text-gray-500">تم التحقق</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="p-4 border-t border-gray-100 dark:border-gray-700">
          <Pagination page={page} lastPage={lastPage} total={total} onChange={(p) => load(p)} />
        </div>
      </div>

      <ConfirmModal
        open={!!decisionTarget}
        onClose={() => { setDecisionTarget(null); setDecision('') }}
        onConfirm={doDecision}
        title={decision === 'approve' ? 'الموافقة على طلب الدفع' : 'رفض طلب الدفع'}
        message={`تأكيد ${decision === 'approve' ? 'اعتماد' : 'رفض'} طلب ${decisionTarget?.user?.name} بمبلغ ${Number(decisionTarget?.amount || 0).toLocaleString('en-US')} ${decisionTarget?.currency === 'IQD' ? 'د.ع' : '$'}؟`}
        danger={decision === 'reject'}
        confirmLabel={decision === 'approve' ? 'اعتماد وتفعيل' : 'رفض الطلب'}
        loading={acting}
      />
    </div>
  )
}
