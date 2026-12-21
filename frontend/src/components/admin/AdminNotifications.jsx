import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { TableSkeleton, ErrorState, EmptyState, formatDateTime } from './AdminUi'
import { useToast } from './ToastContext'

export default function AdminNotifications({ capabilities }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [audience, setAudience] = useState('all')
  const [userSearch, setUserSearch] = useState('')
  const [matches, setMatches] = useState([])
  const [recipient, setRecipient] = useState(null)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [type, setType] = useState('info')
  const [link, setLink] = useState('')
  const [sending, setSending] = useState(false)
  const toast = useToast()
  const canBroadcast = capabilities?.send_notifications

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

  useEffect(() => {
    if (audience !== 'user' || userSearch.trim().length < 2 || recipient) { setMatches([]); return }
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/admin/manage/users', { params: { search: userSearch.trim(), per_page: 8 } })
        setMatches(data.data || [])
      } catch { setMatches([]) }
    }, 250)
    return () => clearTimeout(timer)
  }, [audience, userSearch, recipient])

  const sendNotification = async (event) => {
    event.preventDefault()
    if (audience === 'user' && !recipient) return
    setSending(true)
    try {
      const { data } = await api.post('/admin/manage/notifications', {
        audience,
        ...(audience === 'user' ? { user_id: recipient.id } : {}),
        title: title.trim(), message: message.trim(), type, link: link.trim() || null,
      })
      toast.success(`${data.message} وصل إلى ${data.recipients} حساب.`)
      setTitle(''); setMessage(''); setLink(''); setRecipient(null); setUserSearch('')
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر إرسال الإشعار')
    } finally { setSending(false) }
  }

  const typeLabel = (type) => ({
    'account.registered': 'حساب جديد',
    'upgrade.requested': 'طلب ترقية',
    'payment.requested': 'طلب دفع',
    upgrade_request: 'طلب ترقية',
    payment_request: 'طلب دفع',
  }[type] || type || 'تنبيه')
  const deliveryLabel = (status) => ({
    queued: ['بالانتظار', 'badge-warning'],
    sent: ['أُرسل', 'badge-success'],
    failed: ['تعثر الإرسال', 'badge-danger'],
    skipped: ['داخل النظام فقط', 'badge-neutral'],
  }[status] || ['غير متاح', 'badge-neutral'])
  const visibleItems = items.filter((item) => filter === 'all' || item.email_status === filter)
  const sentCount = items.reduce((count, item) => count + Number(item.email_deliveries?.sent || 0), 0)
  const failedCount = items.reduce((count, item) => count + Number(item.email_deliveries?.failed || 0), 0)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">إشعارات النظام</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">سجل أحداث النظام وحالة البريد المرسل إلى الإدارة</p>
      </div>

      {canBroadcast && <form onSubmit={sendNotification} className="card card-pad space-y-4">
        <div>
          <h2 className="font-bold text-gray-900 dark:text-white">إرسال إشعار للحسابات</h2>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">الإشعار يظهر داخل التطبيق للمستلم، ولا يرسل بريداً إلكترونياً.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">المستلم
            <select className="input mt-1" value={audience} onChange={(e) => { setAudience(e.target.value); setRecipient(null); setUserSearch('') }}>
              <option value="all">كل الحسابات النشطة</option>
              <option value="user">حساب محدد</option>
            </select>
          </label>
          <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">نوع التنبيه
            <select className="input mt-1" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="info">معلومة</option><option value="warning">تنبيه</option><option value="success">تحديث ناجح</option>
            </select>
          </label>
        </div>
        {audience === 'user' && <div className="relative">
          <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">ابحث بالاسم أو البريد أو الهاتف
            <input className="input mt-1" value={recipient ? `${recipient.name} — ${recipient.email}` : userSearch} onChange={(e) => { setRecipient(null); setUserSearch(e.target.value) }} placeholder="اكتب حرفين على الأقل" />
          </label>
          {!recipient && matches.length > 0 && <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
            {matches.map((user) => <li key={user.id}><button type="button" className="w-full rounded-lg px-3 py-2 text-right hover:bg-gray-50 dark:hover:bg-gray-800" onClick={() => { setRecipient(user); setMatches([]) }}>
              <span className="block text-sm font-bold">{user.name}</span><span className="block text-xs text-gray-500" dir="ltr">{user.email} · {user.role}</span>
            </button></li>)}
          </ul>}
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">العنوان
            <input className="input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} minLength={3} required />
          </label>
          <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">رابط داخلي اختياري
            <input className="input mt-1" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="/subscription" maxLength={255} />
          </label>
        </div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300">نص الإشعار
          <textarea className="input mt-1 min-h-24 resize-y" value={message} onChange={(e) => setMessage(e.target.value)} minLength={3} maxLength={2000} required />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-gray-500">سيُسجل الإرسال في سجل العمليات.</span>
          <button type="submit" disabled={sending || (audience === 'user' && !recipient)} className="btn-primary btn-md">{sending ? 'جارٍ الإرسال…' : 'إرسال الإشعار'}</button>
        </div>
      </form>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Summary label="آخر الأحداث" value={items.length} />
        <Summary label="رسائل أُرسلت" value={sentCount} />
        <Summary label="رسائل تعثرت" value={failedCount} />
        <Summary label="بريد غير مفعّل" value={items.filter((item) => item.email_status === 'skipped').length} />
      </div>

      <div className="card card-pad">
        <div className="flex flex-wrap gap-2 mb-4">
          {[['all', 'الكل'], ['queued', 'بالانتظار'], ['sent', 'أُرسل'], ['failed', 'متعثر'], ['skipped', 'داخل النظام فقط']].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key)} className={`badge ${filter === key ? 'badge-accent' : 'badge-neutral'}`}>{label}</button>
          ))}
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : visibleItems.length === 0 ? (
          <EmptyState title="لا توجد إشعارات" />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {visibleItems.map((n) => (
              <li key={n.id} className="py-3 flex items-start gap-3">
                <span className="badge badge-accent shrink-0 mt-0.5">{typeLabel(n.type)}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-800 dark:text-gray-100 text-sm">{n.title}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">{n.message}</p>
                  {n.account && <p className="text-xs text-gray-400 mt-1">الحساب: {n.account.name} · {n.account.role}</p>}
                  {n.email_status && <span className={`badge ${deliveryLabel(n.email_status)[1]} mt-2`}>البريد: {deliveryLabel(n.email_status)[0]}</span>}
                </div>
                <span className="text-xs text-gray-400 shrink-0 whitespace-nowrap">{formatDateTime(n.created_at)}</span>
                {n.action_url && <a href={n.action_url} className="btn-outline btn-xs shrink-0">فتح</a>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Summary({ label, value }) {
  return <div className="card px-4 py-3"><p className="text-xl font-black text-gray-900 dark:text-white">{value}</p><p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{label}</p></div>
}
