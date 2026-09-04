import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { useEffect, useState, Component } from 'react'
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
import Sidebar from './components/Sidebar'
import Dashboard from './components/Dashboard'
import Inventory from './components/Inventory'
import Sales from './components/Sales'
import Warehouses from './components/Warehouses'
import Returns from './components/Returns'
import Warranty from './components/Warranty'
import ExcelImport from './components/ExcelImport'
import BonusEngine from './components/BonusEngine'
import HistoryLogs from './components/HistoryLogs'
import Warnings from './components/Warnings'
import Delivery from './components/Delivery'
import Debt from './components/Debt'
import Marketplace from './components/Marketplace'
import PharmacyDashboard from './components/PharmacyDashboard'
import PosSystem from './components/PosSystem'
import CaptainPortal from './components/CaptainPortal'
import AiAssistant from './components/AiAssistant'
import PharmacyPos from './components/PharmacyPos'
import PharmacyInventory from './components/PharmacyInventory'
import DrugMaster from './components/DrugMaster'
import Branches from './components/Branches'
import PharmacyReports from './components/PharmacyReports'
import PharmacyStaff from './components/PharmacyStaff'
import AdminUserManagement from './components/AdminUserManagement'
import AdminTaskManagement from './components/AdminTaskManagement'
import SupplierDashboard from './components/SupplierDashboard'
import WorkerDashboard from './components/WorkerDashboard'
import ReportsDashboard from './components/ReportsDashboard'
import Notifications from './components/Notifications'
import PharmacySettings from './components/PharmacySettings'
import SubscriptionPage from './components/SubscriptionPage'
import StorePromo from './components/StorePromo'
import PaymentResult from './components/PaymentResult'
import PaymentSimulate from './components/PaymentSimulate'
import DrugStoreSettings from './components/DrugStoreSettings'
import AdminDashboard from './components/AdminDashboard'
import AdminPlans from './components/AdminPlans'
import api from './axios'
import { ThemeProvider } from './ThemeContext'
import { ToastProvider } from './components/admin/ToastContext'
import AdminLayout from './components/admin/AdminLayout'
import PremiumDashboard from './components/admin/AdminDashboard'
import AdminUsers from './components/admin/AdminUsers'
import AdminUserDetails from './components/admin/AdminUserDetails'
import AdminSubscriptions from './components/admin/AdminSubscriptions'
import AdminPlansPage from './components/admin/AdminPlansPage'
import AdminPayments from './components/admin/AdminPayments'
import AdminUpgradeRequests from './components/admin/AdminUpgradeRequests'
import AdminAuditLog from './components/admin/AdminAuditLog'
import AdminNotifications from './components/admin/AdminNotifications'
import AdminSettings from './components/admin/AdminSettings'
import AdminManagers from './components/admin/AdminManagers'
import ImpersonationBanner from './components/admin/ImpersonationBanner'

function App() {
  const [user, setUser] = useState(null)
  const [caps, setCaps] = useState({})
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true))
  const [activeMarketCategory, setActiveMarketCategory] = useState('all')
  const [selectedWarehouse, setSelectedWarehouse] = useState(null)
  const [usdRate, setUsdRate] = useState(1500)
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
        if (response.data.success) setUsdRate(parseFloat(response.data.rate))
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
    if (!['super_admin', 'superadmin', 'سوبر ادمن', 'support_admin', 'supportadmin', 'دعم'].includes(r)) return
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
    localStorage.removeItem('user')
    localStorage.removeItem('token')
    sessionStorage.removeItem('user')
    sessionStorage.removeItem('token')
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
  const isAdminPortal = isSuperAdmin || isSupportAdmin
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
            <Routes>
              <Route path="/" element={<Navigate to="/admin" replace />} />
              <Route path="/admin" element={<AdminLayout user={user} onLogout={handleLogout} />}>
                <Route index element={<PremiumDashboard role={role} capabilities={caps} />} />
                <Route path="users" element={<AdminUsers capabilities={caps} />} />
                <Route path="users/:id" element={<AdminUserDetails capabilities={caps} />} />
                <Route path="subscriptions" element={<AdminSubscriptions capabilities={caps} />} />
                <Route path="plans" element={<AdminPlansPage capabilities={caps} />} />
                <Route path="payments" element={<AdminPayments capabilities={caps} />} />
                <Route path="upgrade-requests" element={<AdminUpgradeRequests capabilities={caps} />} />
                <Route path="audit-log" element={<AdminAuditLog />} />
                <Route path="notifications" element={<AdminNotifications />} />
                <Route path="settings" element={<AdminSettings capabilities={caps} />} />
                <Route path="managers" element={<AdminManagers />} />
              </Route>
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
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
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 dark:text-white flex flex-col md:flex-row overflow-x-hidden max-w-full" dir="rtl">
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
          <header className="bg-white/90 dark:bg-gray-900/90 backdrop-blur-md border-b border-gray-200/80 dark:border-gray-700 h-16 flex items-center justify-between px-4 md:px-6 sticky top-0 z-40">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="القائمة"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <span className="hidden lg:inline-flex items-center gap-2 text-[13px] text-gray-400 dark:text-gray-500 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-success-500" />
                النظام يعمل بنجاح
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-left max-w-[40vw] sm:max-w-none">
                <p className="text-gray-900 dark:text-white font-black text-sm md:text-base leading-tight truncate">{headerStoreName || user.name}</p>
                <p className="text-gray-400 dark:text-gray-500 text-xs font-medium truncate">{roleLabels[role] || role}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-accent-600 flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-gray-800">
                <span className="text-white font-bold text-lg">{user.name?.charAt(0)}</span>
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 md:p-6">
            <ErrorBoundary>
            <Routes>
              {isAdmin && (
        <>
          <Route path="/" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/plans" element={<AdminPlans />} />
        </>
      )}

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
          <Route path="/pos" element={<PosSystem user={user} usdRate={usdRate} setUsdRate={setUsdRate} />} />
          <Route path="/sales" element={<Sales user={user} invoices={invoices} setInvoices={setInvoices} />} />
          <Route path="/import" element={<ExcelImport user={user} />} />
          <Route path="/ai-assistant" element={<AiAssistant user={user} />} />
          <Route path="/warehouses" element={<Warehouses user={user} />} />
          <Route path="/returns" element={<Returns user={user} />} />
          <Route path="/warranty" element={<Warranty user={user} />} />
          <Route path="/bonus" element={<BonusEngine user={user} />} />
          <Route path="/history" element={<HistoryLogs user={user} />} />
          <Route path="/warnings" element={<Warnings user={user} />} />
          <Route path="/delivery" element={<Delivery user={user} />} />
          <Route path="/debt" element={<Debt user={user} usdRate={usdRate} />} />
          <Route path="/reports" element={<ReportsDashboard user={user} usdRate={usdRate} />} />
          <Route path="/notifications" element={<Notifications />} />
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
          <Route path="/orders" element={<Sales user={user} invoices={invoices} setInvoices={setInvoices} />} />
          <Route path="/subscription" element={<SubscriptionPage user={user} onUpgraded={handleStoreUpgrade} />} />
        </>
      )}

      {isPharmacy && (
                <>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<PharmacyDashboard user={user} />} />
                  <Route path="/marketplace" element={<Marketplace user={user} activeCategory={activeMarketCategory} selectedWarehouse={selectedWarehouse} warehouses={warehouses} discounts={discounts} usdRate={usdRate} />} />
                  <Route path="/pharmacy/pos" element={<ErrorBoundary><PharmacyPos user={user} usdRate={usdRate} setUsdRate={setUsdRate} /></ErrorBoundary>} />
                  <Route path="/pharmacy/inventory" element={<PharmacyInventory />} />
                  <Route path="/drug-masters" element={<DrugMaster />} />
                  <Route path="/branches" element={<Branches />} />
                  <Route path="/pharmacy/reports" element={<PharmacyReports user={user} usdRate={usdRate} />} />
                  <Route path="/pharmacy/staff" element={<PharmacyStaff user={user} />} />
                  <Route path="/ai-assistant" element={<AiAssistant />} />
                  <Route path="/debt" element={<Debt user={user} usdRate={usdRate} />} />
                  <Route path="/import" element={<ExcelImport />} />
                  <Route path="/warnings" element={<Warnings user={user} />} />
                  <Route path="/notifications" element={<Notifications />} />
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
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </Router>
    </ThemeProvider>
    </ToastProvider>
  )
}

export default App
