import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { Pagination, TableSkeleton, ErrorState, EmptyState, formatDateTime } from './AdminUi'

export default function AdminAuditLog() {
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const load = useCallback(async (p = 1, q = search) => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/audit-log', { params: { page: p, per_page: 20, search: q || undefined } })
      setRows(data.data)
      setPage(data.current_page)
      setLastPage(data.last_page)
      setTotal(data.total)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل السجل')
    } finally { setLoading(false) }
  }, [search])

  useEffect(() => { load(1, search) }, [load]) // eslint-disable-line
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">سجل العمليات</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">جميع العمليات الإدارية</p>
      </div>

      <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="بحث في السجل..." className="input md:w-80" />

      <div className="card">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-4"><TableSkeleton rows={6} cols={5} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(page)} />
          ) : rows.length === 0 ? (
            <EmptyState title="لا توجد عمليات مسجلة" />
          ) : (
            <table className="table w-full">
              <thead>
                <tr><th>العملية</th><th>المنفذ</th><th>الهدف</th><th>التفاصيل</th><th>التاريخ</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td><span className="badge-info" dir="ltr">{r.action}</span></td>
                    <td className="text-sm text-gray-700 dark:text-gray-200">{r.actor_name}</td>
                    <td className="text-sm text-gray-600 dark:text-gray-300">{r.target_label}</td>
                    <td className="text-xs text-gray-400 max-w-xs truncate">{typeof r.metadata === 'string' ? r.metadata : JSON.stringify(r.metadata || {})}</td>
                    <td className="text-sm text-gray-500 whitespace-nowrap">{formatDateTime(r.created_at)}</td>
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
    </div>
  )
}
