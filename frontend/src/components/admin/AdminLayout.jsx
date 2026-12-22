import { NavLink, useNavigate, Outlet } from 'react-router-dom'
import { useState, useEffect } from 'react'
import api from '../../axios'
import { useToast } from './ToastContext'
import { roleLabel } from './AdminUi'

const NAV = [
  { to: '/admin', end: true, key: 'dashboard', label: 'لوحة التحكم', icon: 'M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z' },
  { to: '/admin/users', key: 'users', label: 'المستخدمون', icon: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z' },
  { to: '/admin/subscriptions', key: 'subscriptions', label: 'الاشتراكات', icon: 'M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z' },
  { to: '/admin/plans', key: 'plans', label: 'الباقات', icon: 'M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6' },
  { to: '/admin/upgrade-requests', key: 'upgrades', label: 'طلبات الترقية', icon: 'M3 17l6-6 4 4 8-8m0 0v5m0-5h-5' },
  { to: '/admin/payments', key: 'payments', label: 'المدفوعات', icon: 'M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z' },
  { to: '/admin/audit-log', key: 'audit', label: 'سجل العمليات', icon: 'M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25' },
  { to: '/admin/notifications', key: 'notifications', label: 'الإشعارات', icon: 'M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0' },
  { to: '/admin/support', key: 'support', label: 'رسائل الدعم', icon: 'M7.5 8.25h9m-9 3h6m-9.75 8.25l1.62-3.24A8.25 8.25 0 1112 20.25H3.75z' },
  { to: '/admin/settings', key: 'settings', label: 'الإعدادات', icon: 'M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.894.149c-.424.07-.764.383-.929.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.397.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.764-.383.93-.78.165-.398.142-.854-.108-1.204l-.526-.738a1.125 1.125 0 01.12-1.45l.773-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z' },
  { to: '/admin/managers', key: 'managers', label: 'إدارة المشرفين', icon: 'M7.5 14.25v2.25m3-4.5v4.5m3-6.75v6.75m6-3a4.5 4.5 0 01-9 0m9 0a4.5 4.5 0 11-9 0m9 0c0 1.2-.46 2.29-1.22 3.11M7.5 6.75a2.25 2.25 0 114.5 0 2.25 2.25 0 01-4.5 0z', superOnly: true },
]

export default function AdminLayout({ user, onLogout, capabilities = {} }) {
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userInfo, setUserInfo] = useState(user)
  const [impersonating, setImpersonating] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    const imp = localStorage.getItem('dawmak_impersonating') === '1'
    setImpersonating(imp)
    if (imp && localStorage.getItem('dawmak_impersonating_name')) {
      setUserInfo((u) => ({
        ...u,
        name: `${localStorage.getItem('dawmak_impersonating_name')} (${localStorage.getItem('dawmak_impersonating_original') || 'مشرف'})`,
      }))
    }
  }, [])

  useEffect(() => {
    const handler = () => {
      const imp = localStorage.getItem('dawmak_impersonating') === '1'
      setImpersonating(imp)
    }
    window.addEventListener('dawmak-impersonation', handler)
    return () => window.removeEventListener('dawmak-impersonation', handler)
  }, [])

  const leaveImpersonation = async () => {
    try {
      const adminToken = localStorage.getItem('dawmak_original_admin_token')
      const adminUserRaw = localStorage.getItem('dawmak_original_admin_user')
      const adminId = localStorage.getItem('dawmak_original_admin_id')
      const adminName = localStorage.getItem('dawmak_original_admin_name')

      // Restore the admin session first (leave endpoint is super.admin-gated)
      if (adminToken) {
        localStorage.setItem('token', adminToken)
        sessionStorage.setItem('token', adminToken)
      }
      if (adminUserRaw) {
        localStorage.setItem('user', adminUserRaw)
        sessionStorage.setItem('user', adminUserRaw)
        try { setUserInfo(JSON.parse(adminUserRaw)) } catch (e) {}
      }
      localStorage.removeItem('dawmak_impersonating')
      localStorage.removeItem('dawmak_impersonating_name')
      localStorage.removeItem('dawmak_impersonating_id')
      localStorage.removeItem('dawmak_impersonating_original')

      // Best-effort backend token hygiene (invalidates the target's impersonation tokens)
      if (adminId) {
        try {
          await api.post('/admin/manage/impersonation/leave', { admin_id: Number(adminId) })
        } catch (e) { /* non-fatal */ }
      }

      window.dispatchEvent(new Event('dawmak-impersonation'))
      setImpersonating(false)
      toast.success(`تم إنهاء التنقل واستعادة ${adminName || 'حساب المشرف'}`)
      navigate('/admin/users', { replace: true })
    } catch (e) {
      toast.error(e.response?.data?.message || 'تعذر إنهاء التنقل')
    }
  }

  const linkBase = (end = false) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors ${end ? '' : ''}`

  const navLinkClass = ({ isActive }) =>
    `${linkBase()} ${
      isActive
        ? 'bg-indigo-50 text-indigo-800 font-semibold ring-1 ring-inset ring-indigo-100 after:absolute after:right-0 after:top-2 after:bottom-2 after:w-[3px] after:rounded-l-full after:bg-indigo-600'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`

  const renderSidebar = (mobile = false) => (
    <div className={`${mobile ? 'lg:hidden' : 'hidden lg:flex'} w-[min(80vw,280px)] lg:w-[264px] h-full flex-col bg-white text-slate-900 border-l border-slate-200 p-4`}>
      <div className="flex items-center gap-3 px-2 pb-5 border-b border-slate-100">
        <img src="/dawmak-mark.svg" alt="داوماك" className="h-10 w-10 rounded-xl object-contain border border-slate-200 bg-white p-1.5" />
        <div>
          <p className="font-bold leading-tight text-slate-900">دوامك</p>
          <p className="text-[11px] text-slate-500 font-medium mt-1">مركز التحكم الإداري</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {NAV.filter((item) => {
          const capabilityByKey = {
            subscriptions: 'view_subscriptions',
            plans: 'manage_plans',
            upgrades: 'view_upgrade_requests',
            payments: 'view_payments',
            audit: 'view_audit_log',
            support: 'view_support',
            settings: 'manage_settings',
            managers: 'manage_admins',
          }
          const required = capabilityByKey[item.key]
          return !required || capabilities[required]
        }).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => mobile && setMobileOpen(false)}
            className={navLinkClass}
          >
            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.7}>
              <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
            </svg>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="mt-4 pt-4 border-t border-white/10 space-y-2">
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 ring-1 ring-indigo-100 shrink-0">
            <span className="text-indigo-700 font-semibold">{userInfo?.name?.charAt(0) || 'م'}</span>
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-800 truncate">{userInfo?.name || 'مشرف'}</p>
            <p className="text-[11px] text-slate-500 truncate">{roleLabel(userInfo?.role)}</p>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.7}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
          </svg>
          تسجيل الخروج
        </button>
      </div>
      {mobile && (
        <button onClick={() => setMobileOpen(false)} className="mt-2 btn-ghost btn-sm !text-emerald-200">
          إغلاق
        </button>
      )}
    </div>
  )

  return (
    <div className="min-h-screen bg-[#f6f7f5] dark:bg-gray-950 text-gray-900 dark:text-white flex" dir="rtl">
      <aside className="hidden lg:flex h-screen sticky top-0 shrink-0">{renderSidebar()} </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute right-0 top-0 h-full">{renderSidebar(true)}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {impersonating && (
          <div className="bg-amber-500 text-amber-950 px-4 py-2 flex items-center justify-center gap-3 text-sm font-bold sticky top-0 z-40">
            <span>أنت تتصفح كـ {userInfo?.name}</span>
            <button onClick={leaveImpersonation} className="underline font-black hover:text-white">
              إنهاء التنقل
            </button>
          </div>
        )}

        <header className="bg-white dark:bg-gray-900 border-b border-[#e7e9e5] dark:border-gray-800 h-16 flex items-center justify-between px-4 md:px-6 sticky top-0 z-40">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors lg:hidden"
              aria-label="القائمة"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="hidden sm:inline-flex items-center gap-2 text-[13px] text-gray-400 dark:text-gray-500 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              مركز التحكم الإداري يعمل بنجاح
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-left">
              <p className="text-gray-900 dark:text-white font-black text-sm md:text-base leading-tight truncate">{userInfo?.name}</p>
              <p className="text-gray-400 dark:text-gray-500 text-xs font-medium truncate">{roleLabel(userInfo?.role)}</p>
            </div>
            <div className="w-10 h-10 rounded-full bg-emerald-600 flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-gray-800">
              <span className="text-white font-bold text-lg">{userInfo?.name?.charAt(0)}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
