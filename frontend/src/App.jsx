import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { useEffect, useState, Component, lazy, Suspense } from 'react'
import Login from './components/Login'

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('ErrorBoundary caught:', error, info) }
  render() {
    if (this.state.error) return <div className="flex items-center justify-center p-8"><div className="card card-pad max-w-md text-center"><h2 className="text-xl font-black text-gray-900 dark:text-white mb-2">حدث خطأ غير متوقع</h2><p className="text-gray-500 mb-6 text-sm">{this.state.error.message}</p><button onClick={() => this.setState({ error: null })} className="btn-primary btn-md">إعادة المحاولة</button></div></div>
    return this.props.children
  }
}
import Sidebar, { NAV, normalizeRole } from './components/Sidebar'
import BottomNav from './components/BottomNav'
const Dashboard = lazy(() => import('./components/Dashboard'))
const Inventory = lazy(() => import('./components/Inventory'))
const Sales = lazy(() => import('./components/Sales'))
const Warehouses = lazy(() => import('./components/Warehouses'))
const Returns = lazy(() => import('./components/Returns'))
const Warranty = lazy(() => import('./components/Warranty'))
const ExcelImport = lazy(() => import('./components/ExcelImport'))
const BonusEngine = lazy(() => import('./components/BonusEngine'))
const HistoryLogs = lazy(() => import('./components/HistoryLogs'))
const Warnings = lazy(() => import('./components/Warnings'))
const Delivery = lazy(() => import('./components/Delivery'))
const Debt = lazy(() => import('./components/Debt'))
const Marketplace = lazy(() => import('./components/Marketplace'))
const PharmacyDashboard = lazy(() => import('./components/PharmacyDashboard'))
const PosSystem = lazy(() => import('./components/PosSystem'))
const CaptainPortal = lazy(() => import('./components/CaptainPortal'))
const AiAssistant = lazy(() => import('./components/AiAssistant'))
const SmartScan = lazy(() => import('./components/SmartScan'))
const PharmacyPos = lazy(() => import('./components/PharmacyPos'))
const PharmacyInventory = lazy(() => import('./components/PharmacyInventory'))
const DrugMaster = lazy(() => import('./components/DrugMaster'))
const Branches = lazy(() => import('./components/Branches'))
const PharmacyReports = lazy(() => import('./components/PharmacyReports'))
const PharmacyStaff = lazy(() => import('./components/PharmacyStaff'))
const AdminUserManagement = lazy(() => import('./components/AdminUserManagement'))
const AdminTaskManagement = lazy(() => import('./components/AdminTaskManagement'))
const SupplierDashboard = lazy(() => import('./components/SupplierDashboard'))
const WorkerDashboard = lazy(() => import('./components/WorkerDashboard'))
const ReportsDashboard = lazy(() => import('./components/ReportsDashboard'))
const Notifications = lazy(() => import('./components/Notifications'))
const SupportPage = lazy(() => import('./components/SupportPage'))
const PharmacySettings = lazy(() => import('./components/PharmacySettings'))
const SubscriptionPage = lazy(() => import('./components/SubscriptionPage'))
const StorePromo = lazy(() => import('./components/StorePromo'))
const PaymentResult = lazy(() => import('./components/PaymentResult'))
const PaymentSimulate = lazy(() => import('./components/PaymentSimulate'))
const DrugStoreSettings = lazy(() => import('./components/DrugStoreSettings'))
const AdminDashboard = lazy(() => import('./components/AdminDashboard'))
const AdminPlans = lazy(() => import('./components/AdminPlans'))
import api from './axios'
import { ThemeProvider } from './ThemeContext'
import { ToastProvider } from './components/admin/ToastContext'
import AdminLayout from './components/admin/AdminLayout'
const PremiumDashboard = lazy(() => import('./components/admin/AdminDashboard'))
const AdminUsers = lazy(() => import('./components/admin/AdminUsers'))
const AdminUserDetails = lazy(() => import('./components/admin/AdminUserDetails'))
const AdminSubscriptions = lazy(() => import('./components/admin/AdminSubscriptions'))
const AdminPlansPage = lazy(() => import('./components/admin/AdminPlansPage'))
const AdminPayments = lazy(() => import('./components/admin/AdminPayments'))
const AdminUpgradeRequests = lazy(() => import('./components/admin/AdminUpgradeRequests'))
const AdminAuditLog = lazy(() => import('./components/admin/AdminAuditLog'))
const AdminNotifications = lazy(() => import('./components/admin/AdminNotifications'))
const AdminSupportInbox = lazy(() => import('./components/admin/AdminSupportInbox'))
const AdminSettings = lazy(() => import('./components/admin/AdminSettings'))
const AdminManagers = lazy(() => import('./components/admin/AdminManagers'))
import ImpersonationBanner from './components/admin/ImpersonationBanner'

function WorkspacePageTitle({ role }) {
  const { pathname } = useLocation()
  const items = (NAV[normalizeRole(role)] || []).flatMap((group) => group.items)
  const active = [...items].sort((a, b) => b[1].length - a[1].length)
    .find(([, path]) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`)))
  return <span className="md:hidden min-w-0 truncate text-sm font-extrabold text-gray-900 dark:text-white">{active?.[0]?.split(' ')[0] || 'داوماك'}</span>
}

function App() {
  const [user, setUser] = useState(null)
  const [caps, setCaps] = useState({})
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true))
  const [activeMarketCategory, setActiveMarketCategory] = useState('all')
  const [selectedWarehouse, setSelectedWarehouse] = useState(null)
  const [usdRate, setUsdRate] = useState(1)
  const [discounts, setDiscounts] = useState([])
  const [invoices, setInvoices] = useState([])
  const [warehouses, setWarehouses] = useState([])

  useEffect(() => {
    const APP_VERSION = '2.1.0'
    const storedVersion = localStorage.getItem('app_version')
    if (storedVersion !== APP_VERSION) {
      localStorage.removeItem('user')
      localStorage.removeItem('token')
      sessionStorage.removeItem('user')
      sessionStorage.removeItem('token')
      localStorage.setItem('app_version', APP_VERSION)
    }
    const storedUser = localStorage.getItem('user')
    const storedToken = localStorage.getItem('token')
    if (storedUser && storedToken) setUser(JSON.parse(storedUser))
  }, [])

  useEffect(() => {
    if (!user) return
    api.get('/settings/usd-rate')
      .then((response) => {
        if (response.data.success) setUsdRate(1)
      })
      .catch(() => {})
  }, [user])

  useEffect(() => {
    if (!user) return
    api.get('/warehouses')
      .then((res) => setWarehouses(Array.isArray(res.data) ? res.data : []))
      .catch(() => setWarehouses([]))
  }, [user])

  useEffect(() => {
    const r = String(user?.role || '').trim().toLowerCase()
    if (!['admin', 'مدير', 'super_admin', 'superadmin', 'سوبر ادمن', 'support_admin', 'supportadmin', 'دعم'].includes(r)) return
    api.get('/admin/me')
      .then((res) => {
        if (res.data.capabilities) setCaps(res.data.capabilities)
      })
      .catch(() => {})
  }, [user?.id]) // eslint-disable-line

  const handleLogin = (userData, token) => {
    const userPayload = JSON.stringify(userData)
    localStorage.setItem('user', userPayload)
    localStorage.setItem('token', token)
    sessionStorage.setItem('user', userPayload)
    sessionStorage.setItem('token', token)
    setUser(userData)
    setCaps({})
  }

  const handleLogout = () => {
    // Every per-account key the app writes (kept in sync with the localStorage
    // calls in components). darkMode / app_version are device preferences.
    ;[
      'user', 'token',
      'pharmacy_name', 'pharmacy_address', 'pharmacy_phone', 'pharmacy_profit_markup',
      'dawmak_store_name', 'dawmak_store_address', 'dawmak_store_phone',
      'marketplace_phone', 'marketplace_location',
      'dawmak_impersonating', 'dawmak_impersonating_id', 'dawmak_impersonating_name', 'dawmak_impersonating_original',
      'dawmak_original_admin_user', 'dawmak_original_admin_token', 'dawmak_original_admin_name', 'dawmak_original_admin_id',
      'pharmacy_settings', 'store_settings', 'dawmak_settings',
    ].forEach((k) => {
      localStorage.removeItem(k)
      sessionStorage.removeItem(k)
    })
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
    setUser(null)
    setCaps({})
  }

  const handleStoreUpgrade = (updatedUser) => {
    const userPayload = JSON.stringify(updatedUser)
    localStorage.setItem('user', userPayload)
    sessionStorage.setItem('user', userPayload)
    setUser(updatedUser)
  }

  if (!user) return <ThemeProvider><Login onLogin={handleLogin} /></ThemeProvider>

  const normalizeRole = (value) => {
    const roleValue = String(value || '').trim().toLowerCase()
    if (['supplier', 'مجهز', 'المجهز'].includes(roleValue)) return 'supplier'
    if (['drug_store', 'drugstore', 'مذخر'].includes(roleValue)) return 'drug_store'
    if (['store', 'متجر'].includes(roleValue)) return 'store'
    if (['cashier', 'كاشير', 'كاشير مبيعات', 'sales_cashier'].includes(roleValue)) return 'cashier'
    if (['worker', 'عامل', 'employee'].includes(roleValue)) return 'worker'
    if (['captain', 'مندوب', 'driver', 'delivery'].includes(roleValue)) return 'captain'
    if (['pharmacy', 'صيدلية'].includes(roleValue)) return 'pharmacy'
    if (['admin', 'مدير'].includes(roleValue)) return 'admin'
    if (['super_admin', 'superadmin', 'سوبر ادمن'].includes(roleValue)) return 'super_admin'
    if (['support_admin', 'supportadmin', 'دعم'].includes(roleValue)) return 'support_admin'
    return roleValue
  }

  const role = normalizeRole(user.role)
  const isAdmin = role === 'admin'
  const isSuperAdmin = role === 'super_admin'
  const isSupportAdmin = role === 'support_admin'
  const isAdminPortal = isAdmin || isSuperAdmin || isSupportAdmin
  const isSupplier = role === 'supplier'
  const isWorker = role === 'worker'
  const isCashier = role === 'cashier'
  const isDrugStore = role === 'drug_store'
  const isPharmacy = role === 'pharmacy'
  const isStore = role === 'store'                                                                          
  const headerStoreName = user?.store_name || localStorage.getItem('dawmak_store_name') || localStorage.getItem('pharmacy_name') || user?.name || ''

  const roleLabels = {
    admin: 'مدير',
    pharmacy: 'صيدلية',
    drug_store: 'مذخر',
    store: 'متجر',
    supplier: 'مجهز',
    cashier: 'كاشير مبيعات',
    worker: 'عامل',
  }

  if (isAdminPortal) {
    return (
      <ToastProvider>
        <ThemeProvider>
          <Router>
            <Suspense fallback={<div className='p-8 text-center'>جارٍ التحميل…</div>}>
            <Routes>
              <Route path="/" element={<Navigate to="/admin" replace />} />
              <Route path="/admin" element={<AdminLayout user={user} onLogout={handleLogout} capabilities={caps} />}>
                <Route index element={<PremiumDashboard role={role} capabilities={caps} />} />
                <Route path="users" element={<AdminUsers capabilities={caps} />} />
                <Route path="users/:id" element={<AdminUserDetails capabilities={caps} />} />
                <Route path="subscriptions" element={<AdminSubscriptions capabilities={caps} />} />
                <Route path="plans" element={<AdminPlansPage capabilities={caps} />} />
                <Route path="payments" element={<AdminPayments capabilities={caps} />} />
                <Route path="upgrade-requests" element={<AdminUpgradeRequests capabilities={caps} />} />
                <Route path="audit-log" element={<AdminAuditLog />} />
                <Route path="notifications" element={<AdminNotifications capabilities={caps} />} />
                <Route path="support" element={<AdminSupportInbox />} />
                <Route path="settings" element={<AdminSettings capabilities={caps} />} />
                <Route path="managers" element={<AdminManagers />} />
              </Route>
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
            </Suspense>
          </Router>
        </ThemeProvider>
      </ToastProvider>
    )
  }

  return (
    <ToastProvider>
    <ThemeProvider>
    <Router>
      <ImpersonationBanner />
      <div className="min-h-screen bg-[#f6f7f5] dark:bg-gray-950 dark:text-white flex flex-col md:flex-row overflow-x-hidden max-w-full" dir="rtl">
        <Sidebar
          user={{ ...user, roleLabel: roleLabels[role] || role }}
          isOpen={sidebarOpen}
          setIsOpen={setSidebarOpen}
          onLogout={handleLogout}
          activeMarketCategory={activeMarketCategory}
          setActiveMarketCategory={setActiveMarketCategory}
          selectedWarehouse={selectedWarehouse}
          setSelectedWarehouse={setSelectedWarehouse}
          warehouses={warehouses}
        />

        <div className="flex-1 min-h-screen flex flex-col min-w-0 overflow-x-hidden">
          <header className="bg-white dark:bg-gray-950 border-b border-[#e7e9e5] dark:border-gray-800 h-[60px] md:h-16 flex items-center justify-between px-3 sm:px-4 md:px-6 sticky top-0 z-40">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white w-10 h-10 shrink-0 flex items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="القائمة"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <WorkspacePageTitle role={role} />
              <span className="hidden lg:inline-flex items-center gap-2 text-[13px] text-gray-400 dark:text-gray-500 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-success-500" />
                النظام يعمل بنجاح
              </span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              {!isAdmin && (
                <Link
                  to="/ai-assistant"
                  title="المساعد الذكي"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-accent-50 dark:bg-accent-900/40 text-accent-700 dark:text-accent-300 border border-accent-200 dark:border-accent-700/60 hover:bg-accent-100 dark:hover:bg-accent-900/60 text-xs sm:text-sm font-bold transition-colors shrink-0"
                >
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z" />
                  </svg>
                  <span className="hidden sm:inline">الذكاء الاصطناعي</span>
                  <span className="sm:hidden">AI</span>
                </Link>
              )}
              <div className="hidden sm:block text-left max-w-[36vw] sm:max-w-none">
                <p className="text-gray-900 dark:text-white font-black text-sm md:text-base leading-tight truncate">{headerStoreName || user.name}</p>
                <p className="text-gray-400 dark:text-gray-500 text-xs font-medium truncate">{roleLabels[role] || role}</p>
              </div>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-accent-600 flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-gray-800">
                <span className="text-white font-bold text-base sm:text-lg">{user.name?.charAt(0)}</span>
              </div>
            </div>
          </header>

          <main className="flex-1 p-3 sm:p-4 md:p-6">
            <ErrorBoundary>
            <Suspense fallback={<div className='p-8 text-center'>جارٍ التحميل…</div>}>
            <Routes>
              {isAdmin && (
        <>
          <Route path="/" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/plans" element={<AdminPlans />} />
        </>
      )}

      <Route path="/notifications" element={<Notifications />} />
      <Route path="/support" element={<SupportPage />} />

      {isCashier && (
        <>
          <Route path="/" element={<Navigate to="/pos" replace />} />
          <Route path="/pos" element={<PosSystem user={user} usdRate={usdRate} setUsdRate={setUsdRate} />} />
          <Route path="/subscription" element={<SubscriptionPage user={user} />} />
        </>
      )}

      {isSupplier && (
        <>
          <Route path="/" element={<Navigate to="/supplier/orders" replace />} />
          <Route path="/supplier/orders" element={<SupplierDashboard user={user} />} />
          <Route path="/subscription" element={<SubscriptionPage user={user} />} />
        </>
      )}

      {isWorker && (
        <>
          <Route path="/" element={<Navigate to="/worker/tasks" replace />} />
          <Route path="/worker/tasks" element={<WorkerDashboard />} />
          <Route path="/subscription" element={<SubscriptionPage user={user} />} />
        </>
      )}

      {isDrugStore && (
        <>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/admin/users" element={<AdminUserManagement />} />
          <Route path="/admin/tasks" element={<AdminTaskManagement />} />
          <Route path="/dashboard" element={<Dashboard user={user} />} />
          <Route path="/supplier/orders" element={<SupplierDashboard user={user} />} />
          <Route path="/inventory" element={<Inventory user={user} discounts={discounts} setDiscounts={setDiscounts} invoices={invoices} setInvoices={setInvoices} usdRate={usdRate} />} />
          <Route path="/inventory/audit" element={<Inventory user={user} discounts={discounts} setDiscounts={setDiscounts} invoices={invoices} setInvoices={setInvoices} usdRate={usdRate} initialTab="audit" />} />
          <Route path="/my-store" element={<Inventory user={user} discounts={discounts} setDiscounts={setDiscounts} invoices={invoices} setInvoices={setInvoices} usdRate={usdRate} initialTab="my-store" />} />
          <Route path="/preparers" element={<Inventory user={user} discounts={discounts} setDiscounts={setDiscounts} invoices={invoices} setInvoices={setInvoices} usdRate={usdRate} initialTab="preparers" />} />
          <Route path="/pos" element={<PosSystem user={user} usdRate={usdRate} setUsdRate={setUsdRate} />} />
          <Route path="/sales" element={<Sales user={user} invoices={invoices} setInvoices={setInvoices} usdRate={usdRate} />} />
          <Route path="/import" element={<ExcelImport user={user} />} />
          <Route path="/ai-assistant" element={<AiAssistant user={user} />} />
          <Route path="/smart-scan" element={<SmartScan user={user} />} />
          <Route path="/warehouses" element={<Warehouses user={user} />} />
          <Route path="/returns" element={<Returns user={user} />} />
          <Route path="/warranty" element={<Warranty user={user} />} />
          <Route path="/bonus" element={<BonusEngine user={user} />} />
          <Route path="/history" element={<HistoryLogs user={user} />} />
          <Route path="/warnings" element={<Warnings user={user} />} />
          <Route path="/delivery" element={<Delivery user={user} />} />
          <Route path="/debt" element={<Debt user={user} usdRate={usdRate} />} />
          <Route path="/reports" element={<ReportsDashboard user={user} usdRate={usdRate} />} />
          <Route path="/subscription" element={<SubscriptionPage user={user} />} />
          <Route path="/settings" element={<DrugStoreSettings user={user} />} />
        </>
      )}

      {(role === 'captain') && (
        <>
          <Route path="/" element={<Navigate to="/captain" replace />} />
          <Route path="/subscription" element={<SubscriptionPage user={user} />} />
        </>
      )}

      {isStore && (
        <>
          <Route path="/" element={<Navigate to="/marketplace" replace />} />
          <Route path="/marketplace" element={<ErrorBoundary><Marketplace user={user} activeCategory={activeMarketCategory} selectedWarehouse={selectedWarehouse} warehouses={warehouses} discounts={discounts} usdRate={usdRate} /></ErrorBoundary>} />
          <Route path="/orders" element={<ErrorBoundary><Marketplace user={user} initialTab="orders" activeCategory={activeMarketCategory} selectedWarehouse={selectedWarehouse} warehouses={warehouses} discounts={discounts} usdRate={usdRate} /></ErrorBoundary>} />
          <Route path="/subscription" element={<SubscriptionPage user={user} onUpgraded={handleStoreUpgrade} />} />
        </>
      )}

      {isPharmacy && (
                <>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<PharmacyDashboard user={user} />} />
                  <Route path="/marketplace" element={<ErrorBoundary><Marketplace user={user} activeCategory={activeMarketCategory} selectedWarehouse={selectedWarehouse} warehouses={warehouses} discounts={discounts} usdRate={usdRate} /></ErrorBoundary>} />
                  <Route path="/orders" element={<ErrorBoundary><Marketplace user={user} initialTab="orders" activeCategory={activeMarketCategory} selectedWarehouse={selectedWarehouse} warehouses={warehouses} discounts={discounts} usdRate={usdRate} /></ErrorBoundary>} />
                  <Route path="/pharmacy/pos" element={<ErrorBoundary><PharmacyPos user={user} usdRate={usdRate} setUsdRate={setUsdRate} /></ErrorBoundary>} />
                  <Route path="/pharmacy/inventory" element={<PharmacyInventory />} />
                  <Route path="/drug-masters" element={<DrugMaster />} />
                  <Route path="/branches" element={<Branches />} />
                  <Route path="/pharmacy/reports" element={<PharmacyReports user={user} usdRate={usdRate} />} />
                  <Route path="/pharmacy/staff" element={<PharmacyStaff user={user} />} />
                  <Route path="/ai-assistant" element={<AiAssistant />} />
                  <Route path="/smart-scan" element={<SmartScan user={user} />} />
                  <Route path="/debt" element={<Debt user={user} usdRate={usdRate} />} />
                  <Route path="/import" element={<ExcelImport />} />
                  <Route path="/warnings" element={<Warnings user={user} />} />
                  <Route path="/subscription" element={<SubscriptionPage user={user} />} />
                  <Route path="/settings" element={<PharmacySettings />} />
                </>
              )}

              <Route path="/captain" element={<CaptainPortal user={user} />} />

              {/* Payment result pages — always inside DAWMAK, never on the backend */}
              <Route path="/subscription/payment/success" element={<PaymentResult outcome="success" user={user} />} />
              <Route path="/subscription/payment/failed" element={<PaymentResult outcome="failed" user={user} />} />
              <Route path="/subscription/payment/pending" element={<PaymentResult outcome="pending" user={user} />} />
              <Route path="/subscription/payment/cancelled" element={<PaymentResult outcome="cancelled" user={user} />} />

              {/* Sandbox development payment simulation page (dev only) */}
              <Route path="/subscription/payment/simulate/:id" element={<PaymentSimulate user={user} />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
            </ErrorBoundary>
          </main>
          <BottomNav role={user?.role} onMore={() => setSidebarOpen(true)} />
        </div>
      </div>
    </Router>
    </ThemeProvider>
    </ToastProvider>
  )
}

export default App
