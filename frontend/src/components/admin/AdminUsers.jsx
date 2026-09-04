import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../../axios'
import { useToast } from './ToastContext'
import { RoleBadge, StatusBadge, Pagination, TableSkeleton, ErrorState, EmptyState, ConfirmModal, formatDate } from './AdminUi'

const FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'pharmacy', label: 'صيدلية' },
  { key: 'drug_store', label: 'مذخر' },
  { key: 'supplier', label: 'مجهز' },
  { key: 'active', label: 'نشط' },
  { key: 'suspended', label: 'موقوف' },
  { key: 'trial', label: 'تجريبي' },
  { key: 'expired', label: 'منتهي الاشتراك' },
]

export default function AdminUsers({ capabilities }) {
  const [users, setUsers] = useState([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [filter, setFilter] = useState('all')
  const [suspendTarget, setSuspendTarget] = useState(null)
  const [acting, setActing] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const canManage = capabilities?.manage_users

  const load = useCallback(async (p = 1, flt = filter, q = search) => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/users', {
        params: { page: p, per_page: 15, filter: flt === 'all' ? undefined : flt, search: q || undefined },
      })
      setUsers(data.data)
      setPage(data.current_page)
      setLastPage(data.last_page)
      setTotal(data.total)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل المستخدمين')
    } finally {
      setLoading(false)
    }
  }, [filter, search])

  useEffect(() => {
    const urlFilter = searchParams.get('filter')
    if (urlFilter && FILTERS.some((f) => f.key === urlFilter)) {
      setFilter(urlFilter)
    }
  }, [searchParams])

  useEffect(() => { load(1, filter, search) }, [filter, search]) // eslint-disable-line

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const doSuspend = async (u) => {
    setActing(true)
    try {
      const { data } = await api.post(`/admin/manage/users/${u.id}/suspend`)
      toast.success(data.message || (u.is_suspended ? 'تم إعادة تفعيل المستخدم' : 'تم إيقاف المستخدم'))
      setSuspendTarget(null)
      load(page)
    } catch (e) {
      toast.error(e.response?.data?.message || 'عملية غير مسموحة')
      setSuspendTarget(null)
    } finally {
      setActing(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">المستخدمون</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">إدارة حسابات المنصة</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`badge cursor-pointer ${filter === f.key ? 'badge-accent' : 'badge-neutral'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative md:w-64">
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="بحث بالاسم أو البريد أو الهاتف..."
            className="input w-full pr-8"
          />
          <svg className="absolute right-2.5 top-2.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
        </div>
      </div>

      <div className="card">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-4"><TableSkeleton rows={5} cols={6} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(page)} />
          ) : users.length === 0 ? (
            <EmptyState title="لا يوجد مستخدمون" message="جرّب تغيير الفلتر أو البحث" />
          ) : (
            <table className="table w-full">
              <thead>
                <tr>
                  <th>المستخدم</th>
                  <th>الدور</th>
                  <th>الاشتراك</th>
                  <th>آخر تسجيل دخول</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td onClick={() => navigate(`/admin/users/${u.id}`)} className="cursor-pointer">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-accent-600 flex items-center justify-center text-white font-bold shrink-0">
                          {u.name?.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 dark:text-white text-sm truncate">{u.name}</p>
                          <p className="text-xs text-gray-400 truncate" dir="ltr">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td><RoleBadge role={u.role} /></td>
                    <td>
                      {u.subscription ? (
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                            {u.subscription.plan?.name}
                          </p>
                          <StatusBadge status={u.subscription.computed?.status} />
                        </div>
                      ) : (
                        <span className="badge-neutral">بدون</span>
                      )}
                    </td>
                    <td className="text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {formatDate(u.last_login_at)}
                    </td>
                    <td>
                      <span className={u.is_suspended ? 'badge-danger' : 'badge-success'}>
                        {u.is_suspended ? 'موقوف' : 'نشط'}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => navigate(`/admin/users/${u.id}`)}
                          className="btn-outline btn-xs !py-1"
                        >
                          التفاصيل
                        </button>
                        {canManage && (
                          <button
                            onClick={() => setSuspendTarget(u)}
                            className={`btn-xs !py-1 ${u.is_suspended ? 'bg-success-500 text-white hover:bg-success-600' : 'bg-red-500 text-white hover:bg-red-600'}`}
                          >
                            {u.is_suspended ? 'تفعيل' : 'إيقاف'}
                          </button>
                        )}
                      </div>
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
        open={!!suspendTarget}
        onClose={() => setSuspendTarget(null)}
        onConfirm={() => doSuspend(suspendTarget)}
        title={suspendTarget?.is_suspended ? 'إعادة تفعيل المستخدم' : 'إيقاف المستخدم'}
        message={suspendTarget?.is_suspended
          ? `هل أنت متأكد من إعادة تفعيل ${suspendTarget?.name}؟`
          : `سيتم منع ${suspendTarget?.name} من تسجيل الدخول فورًا. هل أنت متأكد؟`}
        danger={!suspendTarget?.is_suspended}
        confirmLabel={suspendTarget?.is_suspended ? 'نعم، تفعيل' : 'نعم، إيقاف'}
        loading={acting}
      />
    </div>
  )
}
