import { Link, useLocation } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import axios from '../axios.js'
import { useTheme } from '../ThemeContext'
import { BRAND } from '../branding'

export const normalizeRole = (value) => {
  const roleValue = String(value || '').trim().toLowerCase()
  if (['supplier', 'مجهز', 'المجهز'].includes(roleValue)) return 'supplier'
  if (['drug_store', 'drugstore', 'مذخر'].includes(roleValue)) return 'drug_store'
  if (['store', 'متجر'].includes(roleValue)) return 'store'
  if (['cashier', 'كاشير', 'كاشير مبيعات', 'sales_cashier'].includes(roleValue)) return 'cashier'
  if (['worker', 'عامل', 'employee'].includes(roleValue)) return 'worker'
  if (['captain', 'مندوب', 'driver', 'delivery'].includes(roleValue)) return 'captain'
  if (['pharmacy', 'صيدلية'].includes(roleValue)) return 'pharmacy'
  if (['admin', 'مدير'].includes(roleValue)) return 'admin'
  return roleValue
}

const I = {
  home: 'M3 12l9-9 9 9M5 10v10a1 1 0 001 1h4v-7h4v7h4a1 1 0 001-1V10',
  cart: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z',
  inventory: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  pos: 'M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  sales: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  returns: 'M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
  orders: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  debt: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 3a4 4 0 10-8 0 4 4 0 008 0z',
  staff: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 3a4 4 0 10-8 0 4 4 0 008 0z',
  tasks: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  reports: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14',
  ai: 'M12 8V4m0 4a4 4 0 100 8m0-8a4 4 0 110 8m-6 8a7.977 7.977 0 001.5-1.5M18 12h4m-4 0a7.977 7.977 0 01-1.5 1.5M6 12H2m6.5-1.5L7 9m9 3l-1.5-1.5M8 15l1.5 1.5',
  import: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4',
  warehouse: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  warranty: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  bonus: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  warning: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
  history: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  delivery: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  notification: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
  support: 'M7.5 8.25h9m-9 3h6m-9.75 8.25l1.62-3.24A8.25 8.25 0 1112 20.25H3.75z',
  settings: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
  subscription: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  plans: 'M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z',
  master: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  branches: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  userManage: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 3a4 4 0 10-8 0 4 4 0 008 0z',
  market: 'M11 3L3 7.5 11 12l8-4.5L11 3zm-8 9.5L11 17l8-4.5M3 12.5V18l8 4.5V14',
  out: 'M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1',
  sun: 'M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z',
  moon: 'M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z',
  arrow: 'M9 5l7 7-7 7',
  chevron: 'M19 9l-7 7-7-7',
  user: 'M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm-3-7a7 7 0 100 14 7 7 0 000-14z',
  bellRing: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
}

// Grouped navigation per role.
// drug_store follows the daily workflow. Each destination has one clear home.
export const NAV = {
  admin: [
    { title: 'الرئيسية', items: [['لوحة التحكم', '/admin/dashboard', I.home]] },
    { title: 'الإعدادات', items: [['الباقات والأكواد', '/admin/plans', I.plans], ['إدارة المستخدمين', '/admin/users', I.userManage], ['إدارة المهام', '/admin/tasks', I.tasks]] },
  ],
  drug_store: [
    { title: 'الرئيسية', items: [['لوحة التحكم', '/dashboard', I.home]] },
    { title: 'البيع والحسابات', items: [['نقطة البيع', '/pos', I.pos], ['الفواتير والمبيعات', '/sales', I.sales], ['الاسترداد', '/returns', I.returns], ['الديون والعملاء', '/debt', I.debt]] },
    { title: 'المخزون', items: [['المخزون', '/inventory', I.inventory], ['الجرد', '/inventory/audit', I.history], ['المستودعات', '/warehouses', I.warehouse], ['تحذيرات المخزون', '/warnings', I.warning], ['استيراد المنتجات', '/import', I.import]] },
    { title: 'المتجر والتوريد', items: [['متجري', '/my-store', I.market], ['طلبات التجهيز', '/supplier/orders', I.orders], ['المجهزون', '/preparers', I.userManage], ['التوصيل', '/delivery', I.delivery]] },
    { title: 'الإدارة والتقارير', items: [['المستخدمون والموظفون', '/admin/users', I.userManage], ['المهام', '/admin/tasks', I.tasks], ['البونص', '/bonus', I.bonus], ['الضمان', '/warranty', I.warranty], ['التقارير', '/reports', I.reports]] },
    { title: 'الحساب والخدمات', items: [['المساعد الذكي', '/ai-assistant', I.ai], ['الماسح الذكي والوصفات', '/smart-scan', I.import], ['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['السجل', '/history', I.history], ['الاشتراك', '/subscription', I.subscription], ['الإعدادات', '/settings', I.settings]] },
  ],
  store: [
    { title: 'الرئيسية', items: [['المتجر', '/marketplace', I.market], ['طلباتي', '/orders', I.orders]] },
    { title: 'النظام', items: [['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['الاشتراك', '/subscription', I.subscription]] },
  ],
  supplier: [
    { title: 'الرئيسية', items: [['طلبات التجهيز', '/supplier/orders', I.orders]] },
    { title: 'النظام', items: [['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['الاشتراك', '/subscription', I.subscription]] },
  ],
  worker: [
    { title: 'الرئيسية', items: [['مهامي', '/worker/tasks', I.tasks]] },
    { title: 'النظام', items: [['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['الاشتراك', '/subscription', I.subscription]] },
  ],
  cashier: [
    { title: 'الرئيسية', items: [['نقطة البيع', '/pos', I.pos]] },
    { title: 'النظام', items: [['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['الاشتراك', '/subscription', I.subscription]] },
  ],
  captain: [
    { title: 'الرئيسية', items: [['البوابة', '/captain', I.flashlight]] },
    { title: 'النظام', items: [['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['الاشتراك', '/subscription', I.subscription]] },
  ],
  pharmacy: [
    { title: 'الرئيسية', items: [['لوحة التحكم', '/dashboard', I.home]] },
    { title: 'البيع', items: [['نقطة البيع', '/pharmacy/pos', I.pos], ['المتجر', '/marketplace', I.market], ['الطلبات', '/orders', I.orders], ['الديون والعملاء', '/debt', I.debt]] },
    { title: 'المخزون', items: [['المخزون', '/pharmacy/inventory', I.inventory], ['الفروع', '/branches', I.branches], ['قاعدة الأدوية', '/drug-masters', I.master], ['استيراد', '/import', I.import], ['التحذيرات', '/warnings', I.warning]] },
    { title: 'الإدارة', items: [['الموظفون', '/pharmacy/staff', I.staff], ['التقارير', '/pharmacy/reports', I.reports]] },
    { title: 'الذكاء', items: [['المساعد الذكي', '/ai-assistant', I.ai], ['الماسح الذكي والوصفات', '/smart-scan', I.import]] },
    { title: 'النظام', items: [['الإشعارات', '/notifications', I.notification], ['الدعم', '/support', I.support], ['الإعدادات', '/settings', I.settings], ['الاشتراك', '/subscription', I.subscription]] },
  ],
}

const NOTIF_ROLES = ['admin', 'drug_store', 'pharmacy']

const NavItem = ({ label, path, icon, active, primary, onNavigate }) => (
  <Link to={path} onClick={onNavigate} className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[15.5px] transition-all duration-150 group relative ${primary ? 'font-semibold' : 'font-medium'} ${
    active
      ? 'bg-indigo-50 text-indigo-800 ring-1 ring-inset ring-indigo-100 dark:bg-indigo-400/15 dark:text-indigo-100 dark:ring-indigo-300/20'
      : primary
        ? 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/5'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
  }`}>
    {icon && (
      <svg className={`shrink-0 w-[19px] h-[19px] ${active ? 'text-indigo-700 dark:text-indigo-200' : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d={icon} />
      </svg>
    )}
    <span>{label}</span>
    {active && <span className="absolute right-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-l-full bg-indigo-600 dark:bg-indigo-300" />}
  </Link>
)

const Sidebar = ({ user, isOpen, setIsOpen, onLogout }) => {
  const { darkMode, setDarkMode } = useTheme()
  const location = useLocation()
  const [unreadCount, setUnreadCount] = useState(0)
  const [openGroups, setOpenGroups] = useState({})
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef(null)

  const role = normalizeRole(user.role)
  const hasNotifications = NOTIF_ROLES.includes(role)
  const groups = NAV[role] || []
  const allLinks = groups.flatMap((g) => g.items)
  const quickPathOrder = {
    admin: ['/admin/dashboard', '/admin/plans', '/admin/users'],
    drug_store: ['/dashboard', '/inventory', '/supplier/orders', '/pos'],
    pharmacy: ['/dashboard', '/pharmacy/pos', '/pharmacy/inventory', '/orders'],
    store: ['/marketplace', '/orders'],
    supplier: ['/supplier/orders'],
    worker: ['/worker/tasks'],
    cashier: ['/pos'],
    captain: ['/captain'],
  }
  const quickPaths = quickPathOrder[role] || groups[0]?.items.map(([, path]) => path) || []
  const quickLinks = quickPaths.map((path) => allLinks.find((item) => item[1] === path)).filter(Boolean)
  const otherGroups = groups.map((group) => ({
    ...group,
    items: group.items.filter(([, path]) => !quickLinks.some((item) => item[1] === path)),
  })).filter((group) => group.items.length > 0)
  useEffect(() => {
    const initial = {}
    otherGroups.forEach((g) => {
      const hasActive = g.items.some(([, path]) => isActive(path))
      initial[g.title] = hasActive
    })
    setOpenGroups(initial)
  }, [role, location.pathname])

  useEffect(() => {
    if (!hasNotifications) return
    const fetchUnread = async () => {
      try {
        const res = await axios.get('/notifications/unread-count')
        setUnreadCount(res.data.count ?? res.data)
      } catch (err) { /* ignore */ }
    }
    fetchUnread()
    const interval = setInterval(fetchUnread, 30000)
    return () => clearInterval(interval)
  }, [hasNotifications])

  useEffect(() => {
    const close = (e) => { if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const isActive = (path) => {
    if (location.pathname === path) return true
    if (path === '/' || !location.pathname.startsWith(path + '/')) return false
    const nestedDestinationActive = allLinks.some(([, otherPath]) =>
      otherPath !== path && otherPath.startsWith(path + '/') &&
      (location.pathname === otherPath || location.pathname.startsWith(otherPath + '/'))
    )
    return !nestedDestinationActive
  }
  const roleLabel = user.roleLabel || user.role

  return (
    <>
      {isOpen && <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={() => setIsOpen(false)} />}
      <aside className={`fixed md:sticky top-0 right-0 h-screen w-[min(88vw,320px)] md:w-[264px] bg-white text-slate-900 border-l border-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800 shadow-xl shadow-slate-900/5 dark:shadow-black/20 transition-all duration-300 z-50 flex flex-col flex-shrink-0 overflow-y-auto ${isOpen ? 'translate-x-0' : 'w-0 md:w-[264px] translate-x-full md:translate-x-0'}`}>

        {/* Brand (top) */}
        <div className="flex items-center gap-3 px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <img src="/dawmak-mark.svg" alt={BRAND.name} className="w-11 h-11 rounded-xl object-contain shrink-0 ring-1 ring-slate-200 dark:ring-slate-700 bg-white p-1.5" />
          <div className="flex-1 min-w-0">
            <span className="block font-bold text-slate-900 dark:text-slate-100 text-[17px] leading-tight" dir="ltr">{BRAND.name}</span>
            <span className="block text-[12px] text-slate-500 dark:text-slate-400 font-medium mt-1 truncate">{roleLabel}</span>
          </div>
          {hasNotifications && (
            <Link to="/notifications" className="relative p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors" title="الإشعارات">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d={I.notification} />
              </svg>
              {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center leading-none ring-2 ring-white dark:ring-slate-900">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 py-4 px-3 space-y-5 overflow-y-auto">
          {quickLinks.length > 0 && (
            <section aria-label="اختصارات يومية">
              <p className="px-3 pb-2 text-[11px] font-bold tracking-wide text-slate-400 dark:text-slate-500">ابدأ من هنا</p>
              <div className="space-y-1">
                {quickLinks.map(([label, path, icon]) => (
                  <NavItem key={path} label={label} path={path} icon={icon} active={isActive(path)} primary={true} onNavigate={() => setIsOpen(false)} />
                ))}
              </div>
            </section>
          )}
          {otherGroups.length > 0 && <p className="px-3 -mb-3 text-[11px] font-bold tracking-wide text-slate-400 dark:text-slate-500">باقي الأقسام</p>}
          {otherGroups.map((group) => {
            const active = !!openGroups[group.title]
            return (
              <div key={group.title}>
                <button
                  onClick={() => setOpenGroups((p) => ({ ...p, [group.title]: !p[group.title] }))}
                  className={`w-full !min-h-10 flex items-center justify-between px-3 py-1.5 text-[13px] font-semibold transition-colors rounded-lg ${
                    group.items.some(([, path]) => isActive(path))
                      ? 'text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${group.items.some(([, path]) => isActive(path)) ? 'bg-indigo-500 dark:bg-indigo-300' : 'bg-slate-300 dark:bg-slate-600'}`} />
                    {group.title}
                  </span>
                  <svg className={`w-3.5 h-3.5 transition-transform duration-200 ${active ? '' : '-rotate-90'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d={I.arrow} />
                  </svg>
                </button>
                <div className={`grid transition-all duration-200 ${active ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'} overflow-hidden`}>
                  <div className="min-h-0 space-y-0.5">
                    {group.items.map(([label, path, icon]) => (
                      <NavItem key={path} label={label} path={path} icon={icon} active={isActive(path)} onNavigate={() => setIsOpen(false)} />
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </nav>

        {/* Profile / account (bottom) */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 relative" ref={profileRef}>
          <button
            onClick={() => setProfileOpen((p) => !p)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-400/15 flex items-center justify-center text-indigo-700 dark:text-indigo-200 font-semibold text-base shrink-0 ring-1 ring-indigo-100 dark:ring-indigo-300/20">
              {(user.name || user.email || '؟').charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0 text-right">
              <p className="text-slate-800 dark:text-slate-200 text-[13px] font-semibold truncate">{user.name || 'حسابي'}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" dir="ltr">{user.email}</p>
            </div>
            <svg className={`w-4 h-4 text-slate-400 dark:text-slate-500 transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={I.chevron} />
            </svg>
          </button>

          {profileOpen && (
            <div className="absolute bottom-full mb-2 left-3 right-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-1.5 z-50">
              <div className="px-3 py-2 mb-1.5 border-b border-slate-100 dark:border-slate-700">
                <p className="text-slate-800 dark:text-slate-100 text-sm font-semibold truncate">{roleLabel}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.store_name || ''}</p>
              </div>
              <button onClick={() => setDarkMode(!darkMode)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 text-[13px] font-medium text-right hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d={darkMode ? I.sun : I.moon} /></svg>
                {darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
              </button>
              <button onClick={onLogout} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-red-700 dark:text-red-300 text-[13px] font-medium text-right hover:bg-red-50 dark:hover:bg-red-400/10 hover:text-red-800 dark:hover:text-red-200 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d={I.out} /></svg>
                تسجيل الخروج
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  )
}

export default Sidebar
