import { useEffect, useState, useCallback } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'
import {
  RoleBadge, Pagination, TableSkeleton, ErrorState, EmptyState, ConfirmModal, Modal,
  formatDateTime,
} from './AdminUi'

const ROLE_OPTIONS = [
  { value: 'super_admin', label: 'مشرف عام' },
  { value: 'admin', label: 'مدير' },
  { value: 'support_admin', label: 'دعم' },
]

const ROLE_FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'super_admin', label: 'مشرف عام' },
  { key: 'admin', label: 'مدير' },
  { key: 'support_admin', label: 'دعم' },
]

export default function AdminManagers() {
  const [admins, setAdmins] = useState([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'support_admin' })
  const [formErr, setFormErr] = useState({})
  const [creating, setCreating] = useState(false)

  const [suspendTarget, setSuspendTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [acting, setActing] = useState(false)

  const toast = useToast()

  const load = useCallback(async (p = 1, flt = roleFilter, q = search) => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/manage/admins', {
        params: { page: p, per_page: 15, role: flt === 'all' ? undefined : flt, search: q || undefined },
      })
      setAdmins(data.data)
      setPage(data.current_page)
      setLastPage(data.last_page)
      setTotal(data.total)
    } catch (e) {
      setError(e.response?.data?.message || 'تعذر تحميل حسابات الإدارة')
    } finally {
      setLoading(false)
    }
  }, [roleFilter, search])

  useEffect(() => { load(1, roleFilter, search) }, [roleFilter, search]) // eslint-disable-line

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const create = async () => {
    setCreating(true)
    setFormErr({})
    try {
      await api.post('/admin/manage/admins', form)
      toast.success('تم إنشاء حساب الإدارة بنجاح')
      setCreateOpen(false)
      setForm({ name: '', email: '', password: '', role: 'support_admin' })
      load(1)
    } catch (e) {
      setFormErr(e.response?.data?.errors || {})
      toast.error(e.response?.data?.message || 'تعذر إنشاء الحساب')
    } finally {
      setCreating(false)
    }
  }

  const changeRole = async (u, role) => {
    if (!role || role === u.role) return
    setActing(true)
    try {
      const { data } = await api.put(`/admin/manage/admins/${u.id}/role`, { role })
      toast.success(data.message || 'تم تغيير الدور')
      load(page)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تغيير الدور')
    } finally {
      setActing(false)
    }
  }

  const doSuspend = async (u) => {
    setActing(true)
    try {
      const { data } = await api.post(`/admin/manage/admins/${u.id}/suspend`)
      toast.success(data.message || (u.is_suspended ? 'تم التفعيل' : 'تم التعطيل'))
      setSuspendTarget(null)
      load(page)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر تنفيذ العملية')
      setSuspendTarget(null)
    } finally {
      setActing(false)
    }
  }

  const doDelete = async (u) => {
    setActing(true)
    try {
      const { data } = await api.delete(`/admin/manage/admins/${u.id}`)
      toast.success(data.message || 'تم حذف الحساب')
      setDeleteTarget(null)
      load(page)
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر حذف الحساب')
      setDeleteTarget(null)
    } finally {
      setActing(false)
    }
  }

  const inputCls = 'input w-full'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">إدارة المشرفين</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            إنشاء وتعديل وتعطيل حسابات الإدارة (خاص بالمشرف العام)
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="btn-primary btn-md">
          <span className="inline-flex items-center gap-1.5">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            إضافة مشرف
          </span>
        </button>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {ROLE_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setRoleFilter(f.key)}
              className={`badge cursor-pointer ${roleFilter === f.key ? 'badge-accent' : 'badge-neutral'}`}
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
            <div className="p-4"><TableSkeleton rows={5} cols={5} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(page)} />
          ) : admins.length === 0 ? (
            <EmptyState title="لا توجد حسابات إدارة" message="جرّب تغيير الفلتر أو إضافة مشرف جديد" />
          ) : (
            <table className="table w-full">
              <thead>
                <tr>
                  <th>الإدارة</th>
                  <th>الدور</th>
                  <th>تغيير الدور</th>
                  <th>آخر تسجيل دخول</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((u) => (
                  <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold shrink-0">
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
                      <select
                        value={u.role}
                        disabled={u.id === undefined}
                        onChange={(e) => changeRole(u, e.target.value)}
                        className="input !py-1 text-sm disabled:opacity-50"
                      >
                        {ROLE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {formatDateTime(u.last_login_at)}
                    </td>
                    <td>
                      <span className={u.is_suspended ? 'badge-danger' : 'badge-success'}>
                        {u.is_suspended ? 'معطل' : 'نشط'}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSuspendTarget(u)}
                          disabled={u.is_current}
                          className={`btn-xs !py-1 disabled:opacity-40 ${u.is_suspended ? 'bg-success-500 text-white hover:bg-success-600' : 'bg-red-500 text-white hover:bg-red-600'}`}
                        >
                          {u.is_suspended ? 'تفعيل' : 'تعطيل'}
                        </button>
                        <button
                          onClick={() => setDeleteTarget(u)}
                          disabled={u.role === 'super_admin'}
                          className="btn-outline btn-xs !py-1 disabled:opacity-40 disabled:pointer-events-none"
                        >
                          حذف
                        </button>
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="إضافة حساب إدارة">
        <div className="space-y-4">
          <div>
            <label className="label">الاسم</label>
            <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسم المشرف" />
            {formErr.name && <p className="text-red-500 text-xs mt-1">{formErr.name[0]}</p>}
          </div>
          <div>
            <label className="label">البريد الإلكتروني</label>
            <input dir="ltr" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="admin@example.com" />
            {formErr.email && <p className="text-red-500 text-xs mt-1">{formErr.email[0]}</p>}
          </div>
          <div>
            <label className="label">كلمة المرور</label>
            <input type="password" className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="8 أحرف على الأقل" />
            {formErr.password && <p className="text-red-500 text-xs mt-1">{formErr.password[0]}</p>}
          </div>
          <div>
            <label className="label">الدور</label>
            <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {ROLE_OPTIONS.filter((o) => o.value !== 'super_admin').map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={() => setCreateOpen(false)} className="btn-outline btn-md" disabled={creating}>إلغاء</button>
            <button onClick={create} disabled={creating} className="btn-primary btn-md">
              {creating ? 'جارٍ الإنشاء...' : 'إنشاء الحساب'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={!!suspendTarget}
        onClose={() => setSuspendTarget(null)}
        onConfirm={() => doSuspend(suspendTarget)}
        title={suspendTarget?.is_suspended ? 'إعادة تفعيل الحساب' : 'تعطيل الحساب'}
        message={suspendTarget?.is_suspended
          ? `هل أنت متأكد من إعادة تفعيل ${suspendTarget?.name}؟`
          : `سيتم منع ${suspendTarget?.name} من تسجيل الدخول فورًا. هل أنت متأكد؟`}
        danger={!suspendTarget?.is_suspended}
        confirmLabel={suspendTarget?.is_suspended ? 'نعم، تفعيل' : 'نعم، تعطيل'}
        loading={acting}
      />

      <ConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => doDelete(deleteTarget)}
        title="حذف حساب الإدارة"
        message={`سيتم حذف حساب ${deleteTarget?.name} نهائيًا ولن يتمكن من تسجيل الدخول. هل أنت متأكد؟`}
        confirmLabel="نعم، حذف"
        loading={acting}
      />
    </div>
  )
}
