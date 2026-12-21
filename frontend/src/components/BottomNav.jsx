import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { NAV, normalizeRole } from './Sidebar'

const ROLE_PRIORITY = {
  pharmacy: ['/dashboard', '/pharmacy/pos', '/pharmacy/inventory', '/marketplace'],
  drug_store: ['/dashboard', '/pos', '/inventory', '/supplier/orders'],
  store: ['/marketplace', '/orders'],
  cashier: ['/pos'],
  supplier: ['/supplier/orders'],
  worker: ['/worker/tasks'],
  captain: ['/captain'],
  admin: ['/admin/dashboard', '/admin/users'],
}

export default function BottomNav({ role, onMore }) {
  const { pathname } = useLocation()
  const links = (NAV[normalizeRole(role)] || []).flatMap((g) => g.items)
  const priority = ROLE_PRIORITY[normalizeRole(role)] || []
  const main = priority.map((p) => links.find(([, path]) => path === p)).filter(Boolean).slice(0, 4)
  const hidden = !main.length
  useEffect(() => {
    document.body.classList.toggle('has-bottom-nav', !hidden)
    return () => document.body.classList.remove('has-bottom-nav')
  }, [hidden])
  if (hidden) return null
  const active = (path) => pathname === path || (path !== '/' && pathname.startsWith(path + '/'))

  const Item = ({ label, icon, on, ...props }) => {
    const Tag = props.to ? Link : 'button'
    return (
      <Tag {...props} aria-current={on ? 'page' : undefined}
        className="min-w-0 flex-1 flex flex-col items-center justify-center gap-0.5 px-1 pt-2 pb-1 !text-[10px] !min-h-0 font-semibold text-gray-500 dark:text-gray-400 aria-[current=page]:text-accent-700 dark:aria-[current=page]:text-accent-300">
        <span className={`w-12 h-7 rounded-full flex items-center justify-center transition-colors ${on ? 'bg-accent-100 dark:bg-accent-900/50' : ''}`}>
          <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={on ? 2.2 : 1.7}>
            <path strokeLinecap="round" strokeLinejoin="round" d={icon} />
          </svg>
        </span>
        {label}
      </Tag>
    )
  }

  return (
    <nav aria-label="التنقل الرئيسي" className="md:hidden fixed bottom-0 inset-x-0 z-40 flex bg-white/96 dark:bg-gray-950/96 backdrop-blur-xl border-t border-gray-200/80 dark:border-gray-800 shadow-[0_-8px_30px_rgba(15,23,42,0.08)]"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 6px)' }}>
      {main.map(([label, path, icon]) => <Item key={path} to={path} label={label.split(' ')[0]} icon={icon} on={active(path)} />)}
      <Item type="button" onClick={onMore} label="المزيد" icon="M4 6h16M4 12h16M4 18h16" />
    </nav>
  )
}
