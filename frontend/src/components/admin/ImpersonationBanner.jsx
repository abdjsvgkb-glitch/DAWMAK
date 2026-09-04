import { useEffect, useState } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'

// Global banner shown while an admin is impersonating a business user. Rendered
// above the app chrome in both the admin portal and the legacy layouts so the
// admin can always return to their own account.
export default function ImpersonationBanner() {
  const [active, setActive] = useState(false)
  const [name, setName] = useState('')
  const [leaving, setLeaving] = useState(false)
  const toast = useToast()

  useEffect(() => {
    const update = () => {
      const imp = localStorage.getItem('dawmak_impersonating') === '1'
      setActive(imp)
      setName(localStorage.getItem('dawmak_impersonating_name') || 'المستخدم')
    }
    update()
    window.addEventListener('dawmak-impersonation', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('dawmak-impersonation', update)
      window.removeEventListener('storage', update)
    }
  }, [])

  const leave = async () => {
    if (leaving) return
    setLeaving(true)
    try {
      const adminToken = localStorage.getItem('dawmak_original_admin_token')
      const adminUserRaw = localStorage.getItem('dawmak_original_admin_user')
      const adminId = localStorage.getItem('dawmak_original_admin_id')
      const adminName = localStorage.getItem('dawmak_original_admin_name')

      if (adminToken) {
        localStorage.setItem('token', adminToken)
        sessionStorage.setItem('token', adminToken)
      }
      if (adminUserRaw) {
        localStorage.setItem('user', adminUserRaw)
        sessionStorage.setItem('user', adminUserRaw)
      }
      localStorage.removeItem('dawmak_impersonating')
      localStorage.removeItem('dawmak_impersonating_name')
      localStorage.removeItem('dawmak_impersonating_id')
      localStorage.removeItem('dawmak_impersonating_original')

      if (adminId) {
        try {
          await api.post('/admin/manage/impersonation/leave', { admin_id: Number(adminId) })
        } catch (e) { /* non-fatal */ }
      }

      localStorage.removeItem('dawmak_original_admin_token')
      localStorage.removeItem('dawmak_original_admin_user')
      localStorage.removeItem('dawmak_original_admin_id')
      localStorage.removeItem('dawmak_original_admin_name')

      window.dispatchEvent(new Event('dawmak-impersonation'))
      toast.success(`تم إنهاء التنقل واستعادة ${adminName || 'حساب المشرف'}`)
      window.location.href = '/admin'
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر إنهاء التنقل')
    } finally {
      setLeaving(false)
    }
  }

  if (!active) return null

  return (
    <div className="sticky top-0 z-[60] bg-amber-500 text-amber-950 px-4 py-2 flex items-center justify-center gap-3 text-sm font-bold shadow">
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
      </svg>
      <span>أنت تتصفح الآن كـ {name}</span>
      <button onClick={leave} disabled={leaving} className="underline font-black hover:text-white disabled:opacity-60">
        {leaving ? 'جارٍ العودة...' : 'إنهاء التنقل'}
      </button>
    </div>
  )
}
