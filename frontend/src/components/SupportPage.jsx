import { useCallback, useEffect, useState } from 'react'
import api from '../axios.js'
import { SUPPORT } from '../branding.js'

export default function SupportPage() {
  const [items, setItems] = useState([])
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/support/messages')
      setItems(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل طلبات الدعم')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const submit = async (e) => {
    e.preventDefault()
    if (!subject.trim() || !message.trim()) return
    setSending(true)
    setError('')
    setNotice('')
    try {
      await api.post('/support/messages', { subject: subject.trim(), message: message.trim() })
      setSubject('')
      setMessage('')
      setNotice('وصلت رسالتك للدعم، وتكدر تتابع الرد من هنا أو من الإشعارات.')
      await load()
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر إرسال الرسالة. حاول مرة ثانية.')
    } finally { setSending(false) }
  }

  const time = (value) => value ? new Date(value).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' }) : ''

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <p className="text-sm font-semibold text-accent-700 dark:text-accent-300">مركز المساعدة</p>
        <h1 className="mt-1 text-2xl font-black text-gray-900 dark:text-white">الدعم والمتابعة</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">أرسل المشكلة وتابع رد فريق الدعم من نفس الصفحة.</p>
      </header>

      <section className="card card-pad flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4" aria-labelledby="support-contact-title">
        <div>
          <h2 id="support-contact-title" className="font-bold text-gray-900 dark:text-white">تحتاج مساعدة مباشرة؟</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400" dir="ltr">{SUPPORT.phone}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">راسلنا على واتساب أو اتصل بنا. لا ترسل كلمة مرور أو معلومات بطاقة.</p>
        </div>
        <div className="flex gap-2">
          <a href={SUPPORT.whatsappUrl} target="_blank" rel="noreferrer" className="btn-primary btn-md">واتساب</a>
          <a href={SUPPORT.callUrl} className="btn-outline btn-md">اتصال</a>
        </div>
      </section>

      <form onSubmit={submit} className="card card-pad space-y-3">
        <h2 className="font-bold text-gray-900 dark:text-white">طلب دعم جديد</h2>
        <label className="sr-only" htmlFor="support-subject">عنوان المشكلة</label>
        <input id="support-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="عنوان مختصر للمشكلة" maxLength={255} required />
        <label className="sr-only" htmlFor="support-message">تفاصيل المشكلة</label>
        <textarea id="support-message" className="input min-h-32 resize-y" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="اشرح شنو صار والخطوات اللي سويتها…" maxLength={5000} required />
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-success-50 px-3 py-2 text-sm text-success-800 dark:bg-success-900/30 dark:text-success-200">{notice}</p>}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-gray-400">لا ترسل كلمة المرور أو معلومات الدفع هنا.</span>
          <button type="submit" disabled={sending || !subject.trim() || !message.trim()} className="btn-primary btn-md">{sending ? 'جارٍ الإرسال…' : 'إرسال للدعم'}</button>
        </div>
      </form>

      <section className="space-y-3" aria-labelledby="support-history-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="support-history-title" className="font-bold text-gray-900 dark:text-white">رسائلي السابقة</h2>
          <button type="button" onClick={load} className="btn-outline btn-sm">تحديث</button>
        </div>
        {loading ? <div className="card card-pad text-sm text-gray-500">جارٍ تحميل الرسائل…</div>
          : items.length === 0 ? <div className="card card-pad text-sm text-gray-500">ما عندك طلبات دعم سابقة.</div>
            : items.map((item) => (
              <article key={item.id} className="card p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-bold text-gray-900 dark:text-white">{item.subject}</h3>
                  <span className={`badge ${item.status === 'replied' || item.status === 'closed' ? 'badge-success' : 'badge-warning'}`}>
                    {item.status === 'replied' ? 'تم الرد' : item.status === 'closed' ? 'مغلقة' : 'بانتظار الرد'}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-300">{item.message}</p>
                <time className="block text-xs text-gray-400">أُرسلت {time(item.created_at)}</time>
                {item.reply && <div className="rounded-lg border-r-2 border-accent-600 bg-gray-50 p-3 dark:bg-gray-900">
                  <p className="mb-1 text-xs font-bold text-accent-700 dark:text-accent-300">رد فريق الدعم</p>
                  <p className="whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-200">{item.reply}</p>
                </div>}
              </article>
            ))}
      </section>
    </div>
  )
}
