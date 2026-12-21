import { useCallback, useEffect, useState } from 'react'
import api from '../../axios'
import { EmptyState, ErrorState, Skeleton, formatDateTime } from './AdminUi'
import { useToast } from './ToastContext'

export default function AdminSupportInbox() {
  const [items, setItems] = useState([])
  const [filter, setFilter] = useState('open')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [replyById, setReplyById] = useState({})
  const [sendingId, setSendingId] = useState(null)
  const toast = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/support', { params: { status: filter, per_page: 50 } })
      setItems(data.data || [])
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل رسائل الدعم')
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => { load() }, [load])

  const sendReply = async (item) => {
    const reply = (replyById[item.id] || '').trim()
    if (!reply) return
    setSendingId(item.id)
    try {
      await api.post(`/admin/manage/support/${item.id}/reply`, { reply })
      toast.success('انحفظ الرد وتم تحديث حالة الرسالة.')
      setReplyById((current) => ({ ...current, [item.id]: '' }))
      await load()
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر إرسال الرد')
    } finally {
      setSendingId(null)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">رسائل الدعم</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">رسائل العملاء مع بيانات الحساب اللازمة للمتابعة</p>
        </div>
        <button className="btn-outline btn-sm" type="button" onClick={load}>تحديث</button>
      </header>

      <div className="flex gap-2">
        {[['open', 'تحتاج رد'], ['', 'الكل'], ['replied', 'تم الرد']].map(([value, label]) => (
          <button key={label} type="button" onClick={() => setFilter(value)} className={`badge ${filter === value ? 'badge-accent' : 'badge-neutral'}`}>{label}</button>
        ))}
      </div>

      {loading ? <div className="space-y-3">{[1, 2, 3].map((key) => <Skeleton key={key} className="h-44" />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
          : items.length === 0 ? <div className="card card-pad"><EmptyState title={filter === 'open' ? 'ماكو رسائل تحتاج رد' : 'ماكو رسائل بهذي القائمة'} /></div>
            : <div className="space-y-3">{items.map((item) => (
              <article key={item.id} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 md:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-bold text-gray-900 dark:text-white">{item.subject}</h2>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{item.user?.name} · <span dir="ltr">{item.user?.email}</span>{item.user?.phone ? ` · ${item.user.phone}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`badge ${item.status === 'open' ? 'badge-warning' : 'badge-success'}`}>{item.status === 'open' ? 'تحتاج رد' : 'تم الرد'}</span>
                    <time className="text-xs text-gray-400">{formatDateTime(item.created_at)}</time>
                  </div>
                </div>
                <p className="mt-4 text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap leading-6">{item.message}</p>
                {item.reply && <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-900 p-3"><p className="text-xs font-bold text-gray-500 mb-1">آخر رد</p><p className="text-sm whitespace-pre-wrap">{item.reply}</p></div>}
                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <textarea value={replyById[item.id] || ''} onChange={(event) => setReplyById((current) => ({ ...current, [item.id]: event.target.value }))} className="input min-h-20 flex-1" maxLength={5000} placeholder="اكتب رد واضح للعميل" aria-label={`الرد على ${item.subject}`} />
                  <button type="button" disabled={sendingId === item.id || !(replyById[item.id] || '').trim()} onClick={() => sendReply(item)} className="btn-primary btn-sm self-end sm:self-center">{sendingId === item.id ? 'جارٍ الحفظ…' : 'حفظ الرد'}</button>
                </div>
              </article>
            ))}</div>}
    </div>
  )
}
