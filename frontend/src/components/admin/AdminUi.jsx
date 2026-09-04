export function formatDate(v) {
  if (!v) return '—'
  const d = new Date(v)
  if (isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(v) {
  if (!v) return '—'
  const d = new Date(v)
  if (isNaN(d.getTime())) return String(v)
  return (
    d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  )
}

export const roleLabel = (r) =>
  ({
    super_admin: 'مشرف عام',
    admin: 'مدير',
    support_admin: 'دعم',
    pharmacy: 'صيدلية',
    drug_store: 'مذخر',
    store: 'متجر',
    supplier: 'مجهز',
    cashier: 'كاشير',
    worker: 'عامل',
    captain: 'مندوب',
  }[r] || r || '—')

export const ROLE_BADGE = {
  super_admin: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  admin: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
  support_admin: 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
  pharmacy: 'bg-success-100 text-success-700 dark:bg-success-900/40 dark:text-success-300',
  drug_store: 'bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300',
  store: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
  supplier: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  cashier: 'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300',
  worker: 'bg-lime-100 text-lime-700 dark:bg-lime-900/40 dark:text-lime-300',
  captain: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',
}

export const SUB_STATUS = {
  active: { label: 'نشط', cls: 'badge-success' },
  expiring_soon: { label: 'ينتهي قريبًا', cls: 'badge-warning' },
  expired: { label: 'منتهي', cls: 'badge-danger' },
  suspended: { label: 'موقوف', cls: 'badge-neutral' },
  cancelled: { label: 'ملغي', cls: 'badge-neutral' },
  trial: { label: 'تجريبي', cls: 'badge-info' },
  pending: { label: 'قيد الانتظار', cls: 'badge-warning' },
}

export const PAY_STATUS = {
  pending: { label: 'قيد الانتظار', cls: 'badge-warning' },
  paid: { label: 'مدفوع', cls: 'badge-success' },
  rejected: { label: 'مرفوض', cls: 'badge-danger' },
  refunded: { label: 'مسترجع', cls: 'badge-neutral' },
}

export function StatusBadge({ status, map = SUB_STATUS }) {
  const s = map[status] || { label: status, cls: 'badge-neutral' }
  return <span className={s.cls}>{s.label}</span>
}

export function RoleBadge({ role }) {
  const cls = ROLE_BADGE[role] || 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
  return <span className={`badge ${cls}`}>{roleLabel(role)}</span>
}

export function Skeleton({ className = 'h-4' }) {
  return <div className={`${className} animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700`} />
}

export function TableSkeleton({ rows = 5, cols = 5 }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className="h-5 flex-1" />
          ))}
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ title = 'لا توجد بيانات', message = '', action }) {
  return (
    <div className="py-14 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-300">
        <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
        </svg>
      </div>
      <h3 className="text-base font-bold text-gray-800 dark:text-gray-100 mb-1">{title}</h3>
      {message && <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{message}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ message = 'حدث خطأ أثناء تحميل البيانات', onRetry }) {
  return (
    <div className="py-14 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300">
        <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
        </svg>
      </div>
      <h3 className="text-base font-bold text-gray-800 dark:text-gray-100 mb-1">فشل التحميل</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-primary btn-md">
          إعادة المحاولة
        </button>
      )}
    </div>
  )
}

export function Pagination({ page, lastPage, total, onChange }) {
  if (!lastPage || lastPage <= 1) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mt-4 text-sm">
      <span className="text-gray-500 dark:text-gray-400">
        المجموع: <b className="text-gray-800 dark:text-gray-100">{total}</b>
      </span>
      <div className="flex items-center gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className="btn-outline btn-sm"
        >
          السابق
        </button>
        <span className="px-2 font-semibold text-gray-700 dark:text-gray-200">
          {page} / {lastPage}
        </span>
        <button
          disabled={page >= lastPage}
          onClick={() => onChange(page + 1)}
          className="btn-outline btn-sm"
        >
          التالي
        </button>
      </div>
    </div>
  )
}

export function StatCard({ icon, label, value, sub, color = 'accent', onClick, loading }) {
  const colorMap = {
    accent: 'bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300',
    success: 'bg-success-100 text-success-700 dark:bg-success-900/40 dark:text-success-300',
    warning: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    danger: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    info: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
    navy: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
    emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  }
  const ic = colorMap[color] || colorMap.accent
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`card card-pad text-right w-full ${onClick ? 'cursor-pointer hover:shadow-lg hover:-translate-y-0.5 transition-all' : 'cursor-default'}`}
    >
      <div className="flex items-center gap-3">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${ic}`}>
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate">{label}</p>
          <p className="text-xl md:text-2xl font-black text-gray-900 dark:text-white tabular-nums leading-tight">
            {loading ? <Skeleton className="h-6 w-16" /> : value}
          </p>
          {sub && <p className="text-[11px] text-gray-400 dark:text-gray-500 truncate">{sub}</p>}
        </div>
      </div>
    </button>
  )
}

export function Modal({ open, onClose, title, children, footer }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-black text-gray-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 dark:hover:text-white" aria-label="إغلاق">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div>{children}</div>
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmModal({ open, onClose, onConfirm, title = 'تأكيد العملية', message, confirmLabel = 'تأكيد', danger = true, loading = false }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button onClick={onClose} className="btn-outline btn-md" disabled={loading}>
            إلغاء
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={danger ? 'btn-danger btn-md' : 'btn-primary btn-md'}
          >
            {loading ? 'جارٍ التنفيذ...' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-gray-600 dark:text-gray-300">{message}</p>
    </Modal>
  )
}
