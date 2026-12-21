import { useState, useEffect } from 'react'
import axios from '../axios.js'
import { useNavigate } from 'react-router-dom'

function Notifications() {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const navigate = useNavigate()

  const fetchNotifications = async () => {
    try {
      const res = await axios.get('/notifications')
      setNotifications(Array.isArray(res.data) ? res.data : [])
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل الإشعارات. حاول تحديث الصفحة.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchNotifications()
  }, [])

  const handleMarkRead = async (id) => {
    try {
      await axios.patch(`/notifications/${id}/read`)
      setNotifications(prev =>
        prev.map(n => n.id === id ? { ...n, is_read: true } : n)
      )
      return true
    } catch (err) {
      setError('تعذر تحديث حالة الإشعار.')
      return false
    }
  }

  const handleClick = (notification) => {
    if (!notification.is_read) {
      void handleMarkRead(notification.id)
    }
    if (notification.link) {
      navigate(notification.link)
    }
  }

  const handleMarkAllRead = async () => {
    try {
      await axios.post('/notifications/mark-all-read')
      setNotifications(prev =>
        prev.map(n => ({ ...n, is_read: true }))
      )
    } catch (err) {
      setError('تعذر تحديد الإشعارات كمقروءة.')
    }
  }

  const handleDelete = async (id) => {
    try {
      await axios.delete(`/notifications/${id}`)
      setNotifications(prev => prev.filter(n => n.id !== id))
    } catch (err) {
      setError('تعذر حذف الإشعار.')
    }
  }

  const unreadCount = notifications.filter(n => !n.is_read).length

  const typeIcons = {
    order_created: 'M12 6v6m0 0v6m0-6h6m-6 0H6',
    order_approved: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    order_assigned: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
    order_accepted: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    order_completed: 'M5 13l4 4L19 7',
    debt_created: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    debt_paid: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    low_stock: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
    info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    warning: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
    success: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    error: 'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z',
  }

  const typeColors = {
    order_created: 'bg-accent-50 text-accent-700 dark:bg-accent-900/40 dark:text-accent-200',
    order_approved: 'bg-success-50 text-success-700 dark:bg-success-900/40 dark:text-success-200',
    order_assigned: 'bg-sky-50 text-sky-700 dark:bg-sky-900/40 dark:text-sky-200',
    order_accepted: 'bg-success-50 text-success-700 dark:bg-success-900/40 dark:text-success-200',
    order_completed: 'bg-success-50 text-success-700 dark:bg-success-900/40 dark:text-success-200',
    debt_created: 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-200',
    debt_paid: 'bg-success-50 text-success-700 dark:bg-success-900/40 dark:text-success-200',
    low_stock: 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200',
    info: 'bg-accent-50 text-accent-700 dark:bg-accent-900/40 dark:text-accent-200',
    warning: 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200',
    success: 'bg-success-50 text-success-700 dark:bg-success-900/40 dark:text-success-200',
    error: 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-200',
  }

  const formatTime = (dateStr) => {
    if (!dateStr) return ''
    const d = new Date(dateStr)
    const now = new Date()
    const diff = now - d
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return 'الآن'
    if (mins < 60) return `منذ ${mins} دقيقة`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `منذ ${hours} ساعة`
    const days = Math.floor(hours / 24)
    if (days < 7) return `منذ ${days} يوم`
    return d.toLocaleDateString('ar-SA')
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-40">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-accent-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <span className="text-gray-500 dark:text-gray-400 font-semibold">جارٍ تحميل الإشعارات...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-extrabold text-gray-900 dark:text-gray-100">الإشعارات</h1>
          {unreadCount > 0 && (
            <span className="badge badge-danger">
              {unreadCount} غير مقروء
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="btn btn-primary btn-md"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            تحديد الكل كمقروء
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="تصفية الإشعارات">
        {[['all', 'الكل'], ['unread', 'غير المقروء']].map(([key, label]) => <button key={key} type="button" onClick={() => setFilter(key)} className={`badge ${filter === key ? 'badge-accent' : 'badge-neutral'}`}>{label}</button>)}
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</p>}

      {(filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications).length === 0 ? (
        <div className="card card-pad py-12 md:py-16 text-center">
          <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-accent-50 dark:bg-accent-900/40 flex items-center justify-center">
            <svg className="w-10 h-10 text-accent-600 dark:text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">لا توجد إشعارات</h3>
          <p className="text-sm md:text-base text-gray-500 dark:text-gray-400">{filter === 'unread' ? 'ما عندك إشعارات غير مقروءة.' : 'راح تظهر هنا تحديثات حسابك وطلباتك.'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications).map((notification) => {
            const isUnread = !notification.read_at
            const iconPath = typeIcons[notification.type] || typeIcons.info
            const color = typeColors[notification.type] || typeColors.info

            return (
              <div
                key={notification.id}
                onClick={() => handleClick(notification)}
                className={`card p-3 sm:p-4 cursor-pointer transition-colors hover:border-gray-300 dark:hover:border-gray-600 relative ${
                  isUnread
                    ? 'border-r-4 border-r-accent-600'
                    : 'opacity-70'
                }`}
              >
                {isUnread && (
                  <span className="absolute top-4 left-4 w-2.5 h-2.5 rounded-full bg-accent-600" aria-hidden="true" />
                )}
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center flex-shrink-0`}>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={iconPath} />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3 className={`text-base font-bold ${isUnread ? 'text-gray-900 dark:text-gray-100' : 'text-gray-600 dark:text-gray-400'}`}>
                        {notification.title}
                      </h3>
                      <span className="text-xs text-gray-400 dark:text-gray-500 font-semibold whitespace-nowrap">
                        {formatTime(notification.created_at)}
                      </span>
                    </div>
                    <p className={`text-sm leading-relaxed ${isUnread ? 'text-gray-700 dark:text-gray-300' : 'text-gray-500 dark:text-gray-400'}`}>
                      {notification.message}
                    </p>
                    {notification.link && (
                      <span className="inline-flex items-center gap-1 mt-2 text-xs font-bold text-accent-600 dark:text-accent-300">
                        اضغط للذهاب
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9-7-9-7M3 12h18" />
                        </svg>
                      </span>
                    )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDelete(notification.id)
                    }}
                    className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-xl transition-all flex-shrink-0"
                    aria-label="حذف الإشعار"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default Notifications
