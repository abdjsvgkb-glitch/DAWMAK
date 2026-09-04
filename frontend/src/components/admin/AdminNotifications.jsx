import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { TableSkeleton, ErrorState, EmptyState, formatDateTime } from './AdminUi'

export default function AdminNotifications() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/notifications')
      setItems(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل الإشعارات')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const typeBadge = (t) =>
    t === 'upgrade_approved' ? 'badge-success' : t === 'upgrade_rejected' ? 'badge-danger' : t === 'payment' ? 'badge-info' : 'badge-neutral'

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">إشعارات النظام</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">آخر الإشعارات الموجهة للإدارة</p>
      </div>

      <div className="card card-pad">
        {loading ? (
          <TableSkeleton rows={4} cols={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState title="لا توجد إشعارات" />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {items.map((n) => (
              <li key={n.id} className="py-3 flex items-start gap-3">
                <span className={`badge ${typeBadge(n.type)} shrink-0 mt-0.5`}>{n.type}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-800 dark:text-gray-100 text-sm">{n.title}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">{n.message}</p>
                </div>
                <span className="text-xs text-gray-400 shrink-0 whitespace-nowrap">{formatDateTime(n.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
