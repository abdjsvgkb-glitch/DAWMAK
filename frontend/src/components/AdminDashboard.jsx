import { useState, useEffect, useCallback } from 'react'
import axios from '../axios.js'

const roleLabels = { supplier: 'مجهز', cashier: 'كاشير', worker: 'عامل', captain: 'مندوب', pharmacy: 'صيدلية', drug_store: 'مذخر', store: 'متجر', admin: 'مدير' }
const roleColors = { supplier: 'bg-amber-100 text-amber-700', cashier: 'bg-pink-100 text-pink-700', worker: 'bg-gray-100 text-gray-700', captain: 'bg-cyan-100 text-cyan-700' }
const statusLabels = { pending: 'قيد الانتظار', accepted: 'مقبول', rejected: 'مرفوض', preparing: 'قيد التجهيز', completed: 'مكتمل', returned: 'مرتجع', cancelled: 'ملغي', delivered: 'تم التوصيل' }
const statusColors = { pending: 'bg-yellow-100 text-yellow-700', accepted: 'bg-blue-100 text-blue-700', rejected: 'bg-red-100 text-red-700', preparing: 'bg-purple-100 text-purple-700', completed: 'bg-green-100 text-green-700', returned: 'bg-orange-100 text-orange-700', cancelled: 'bg-gray-100 text-gray-500', delivered: 'bg-emerald-100 text-emerald-700' }

const tabs = [
  { key: 'overview', label: 'نظرة عامة', icon: '📊' },
  { key: 'pharmacies', label: 'الصيدليات', icon: '💊' },
  { key: 'drugstores', label: 'المذاخر', icon: '🏪' },
  { key: 'stores', label: 'المتاجر', icon: '🛒' },
  { key: 'orders', label: 'الطلبات', icon: '📦' },
  { key: 'products', label: 'المنتجات', icon: '📋' },
  { key: 'clients', label: 'العملاء', icon: '👥' },
  { key: 'deliveries', label: 'التوصيل', icon: '🚚' },
  { key: 'ratings', label: 'التقييمات', icon: '⭐' },
  { key: 'support', label: 'الرسائل', icon: '💬' },
  { key: 'upgrades', label: 'طلبات الترقية', icon: '⬆️' },
]

function AdminDashboard() {
  const [tab, setTab] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const [stats, setStats] = useState(null)
  const [pharmacies, setPharmacies] = useState([])
  const [drugStores, setDrugStores] = useState([])
  const [stores, setStores] = useState([])
  const [orders, setOrders] = useState({ data: [], total: 0 })
  const [products, setProducts] = useState({ data: [], total: 0 })
  const [clients, setClients] = useState({ data: [], total: 0 })
  const [deliveries, setDeliveries] = useState({ data: [], total: 0 })
  const [ratings, setRatings] = useState({ data: [], total: 0 })
  const [support, setSupport] = useState({ data: [], total: 0 })
  const [upgrades, setUpgrades] = useState({ data: [], total: 0 })
  const [plans, setPlans] = useState([])

  const [selectedStore, setSelectedStore] = useState(null)
  const [storeAccounts, setStoreAccounts] = useState([])
  const [storeLoading, setStoreLoading] = useState(false)
  const [changePlanTarget, setChangePlanTarget] = useState(null)
  const [changePlanId, setChangePlanId] = useState('')
  const [replyTarget, setReplyTarget] = useState(null)
  const [replyText, setReplyText] = useState('')
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [showNotifDrop, setShowNotifDrop] = useState(false)

  const [page, setPage] = useState(1)
  const [orderFilter, setOrderFilter] = useState('all')

  const fetchAll = useCallback(async () => {
    try {
      const [statsRes, phRes, dsRes, stRes, plRes, notifRes, unreadRes] = await Promise.all([
        axios.get('/admin/stats'),
        axios.get('/admin/pharmacies/stats'),
        axios.get('/admin/drug-stores/stats'),
        axios.get('/admin/stores'),
        axios.get('/subscription/plans'),
        axios.get('/notifications'),
        axios.get('/notifications/unread-count'),
      ])
      setStats(statsRes.data)
      setPharmacies(phRes.data)
      setDrugStores(dsRes.data)
      setStores(stRes.data)
      setPlans(plRes.data)
      setNotifications(notifRes.data?.data || notifRes.data || [])
      setUnreadCount(unreadRes.data?.count ?? 0)
    } catch (err) {
      setError('تعذر تحميل البيانات')
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchTabData = useCallback(async (currentTab) => {
    try {
      if (currentTab === 'orders') {
        const params = { page, per_page: 15 }
        if (orderFilter !== 'all') params.status = orderFilter
        const res = await axios.get('/admin/orders', { params })
        setOrders(res.data)
      } else if (currentTab === 'products') {
        const res = await axios.get('/admin/products', { params: { page, per_page: 15, search } })
        setProducts(res.data)
      } else if (currentTab === 'clients') {
        const res = await axios.get('/admin/clients', { params: { page, per_page: 15 } })
        setClients(res.data)
      } else if (currentTab === 'deliveries') {
        const res = await axios.get('/admin/deliveries', { params: { page, per_page: 15 } })
        setDeliveries(res.data)
      } else if (currentTab === 'ratings') {
        const res = await axios.get('/admin/ratings', { params: { page, per_page: 15 } })
        setRatings(res.data)
      } else if (currentTab === 'support') {
        const res = await axios.get('/admin/support', { params: { page, per_page: 15 } })
        setSupport(res.data)
      } else if (currentTab === 'upgrades') {
        const res = await axios.get('/admin/upgrade-requests', { params: { page, per_page: 15 } })
        setUpgrades(res.data)
      }
    } catch (err) {
      console.error(err)
    }
  }, [page, orderFilter, search])

  useEffect(() => { fetchAll() }, [fetchAll])
  useEffect(() => { if (tab !== 'overview' && tab !== 'pharmacies' && tab !== 'drugstores' && tab !== 'stores') { setPage(1); fetchTabData(tab) } }, [tab, fetchTabData])
  useEffect(() => {
    if (!showNotifDrop) return
    const handler = (e) => {
      if (!e.target.closest('[data-notif-bell]')) setShowNotifDrop(false)
    }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [showNotifDrop])

  const showMsg = (msg) => { setMessage(msg); setError(null); setTimeout(() => setMessage(null), 4000) }
  const showErr = (msg) => { setError(msg); setMessage(null) }

  const handleCancelSubscription = async (subId) => { try { const r = await axios.post(`/admin/subscriptions/${subId}/cancel`); showMsg(r.data.message); fetchAll(); if (selectedStore) viewStoreAccounts(selectedStore.id) } catch (e) { showErr(e.response?.data?.message || 'فشلت العملية') } }
  const handleReactivate = async (subId) => { try { const r = await axios.post(`/admin/subscriptions/${subId}/reactivate`); showMsg(r.data.message); fetchAll(); if (selectedStore) viewStoreAccounts(selectedStore.id) } catch (e) { showErr(e.response?.data?.message || 'فشلت العملية') } }
  const handleChangePlan = async (subId) => { if (!changePlanId) return; try { const r = await axios.post(`/admin/subscriptions/${subId}/change-plan`, { plan_id: changePlanId }); showMsg(r.data.message); setChangePlanTarget(null); fetchAll(); if (selectedStore) viewStoreAccounts(selectedStore.id) } catch (e) { showErr(e.response?.data?.message || 'فشلت العملية') } }
  const handleToggleSuspend = async (user) => { try { const r = await axios.post(`/admin/users/${user.id}/toggle-suspend`); showMsg(r.data.message); fetchAll(); if (selectedStore) viewStoreAccounts(selectedStore.id) } catch (e) { showErr(e.response?.data?.message || 'فشلت العملية') } }
  const handleDeleteUser = async (user) => { if (!confirm(`هل أنت متأكد من حذف "${user.name}"؟`)) return; try { const r = await axios.delete(`/admin/users/${user.id}`); showMsg(r.data.message); fetchAll(); if (selectedStore) viewStoreAccounts(selectedStore.id) } catch (e) { showErr(e.response?.data?.message || 'فشلت العملية') } }

  const handleReply = async () => { if (!replyText.trim() || !replyTarget) return; try { const r = await axios.post(`/admin/support/${replyTarget.id}/reply`, { reply: replyText }); showMsg(r.data.message); setReplyTarget(null); setReplyText(''); fetchTabData('support') } catch (e) { showErr(e.response?.data?.message || 'فشلت العملية') } }

  const viewStoreAccounts = async (storeId) => { setStoreLoading(true); try { const r = await axios.get(`/admin/drug-stores/${storeId}/accounts`); setSelectedStore(r.data.drug_store); setStoreAccounts(r.data.accounts) } catch (e) { showErr('تعذر تحميل حسابات المذخر') } finally { setStoreLoading(false) } }

  const markNotifRead = async (id) => {
    try {
      await axios.patch(`/notifications/${id}/read`)
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
      setUnreadCount(prev => Math.max(0, prev - 1))
    } catch (e) {}
  }

  const markAllNotifsRead = async () => {
    try {
      await axios.post('/notifications/mark-all-read')
      setNotifications(prev => prev.map(n => ({ ...n, read_at: new Date().toISOString() })))
      setUnreadCount(0)
    } catch (e) {}
  }

  const latestSub = (user) => user.subscriptions?.[0] || null
  const subInfo = (sub) => { if (!sub) return { planName: '—', endsAt: '—', active: false, daysLeft: 0 }; const active = sub.status === 'active' && new Date(sub.ends_at) >= new Date(); const daysLeft = active ? Math.max(0, Math.ceil((new Date(sub.ends_at) - new Date()) / 86400000)) : 0; return { planName: sub.plan?.name || '—', endsAt: sub.ends_at, active, daysLeft, status: sub.status } }

  const filterList = (list) => list.filter(item => { const ms = !search || item.name?.toLowerCase().includes(search.toLowerCase()) || item.email?.toLowerCase().includes(search.toLowerCase()); if (!ms) return false; if (filter === 'active') return latestSub(item)?.status === 'active' && new Date(latestSub(item)?.ends_at) >= new Date(); if (filter === 'expired') { const s = latestSub(item); return !s || s.status !== 'active' || new Date(s.ends_at) < new Date() } if (filter === 'suspended') return !!item.suspended_at; return true })

  if (loading) return <div className="flex items-center justify-center min-h-[400px]"><div className="text-center"><div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" /><span className="text-gray-500 font-semibold">جارٍ التحميل...</span></div></div>

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-black text-gray-900 dark:text-white">لوحة تحكم المدير</h1>
        <div className="relative" data-notif-bell>
          <button onClick={() => setShowNotifDrop(!showNotifDrop)} className="relative p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 transition-all">
            <svg className="w-6 h-6 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
            {unreadCount > 0 && <span className="absolute -top-1 -left-1 w-5 h-5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">{unreadCount}</span>}
          </button>
          {showNotifDrop && (
            <div className="absolute left-0 top-12 w-80 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl z-50 overflow-hidden">
              <div className="p-3 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                <span className="font-black text-sm text-gray-900 dark:text-white">الإشعارات</span>
                {unreadCount > 0 && <button onClick={markAllNotifsRead} className="text-xs text-amber-600 font-bold hover:underline">تعليم الكل كمقروء</button>}
              </div>
              <div className="max-h-80 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="p-4 text-center text-sm text-gray-400">لا توجد إشعارات</div>
                ) : notifications.slice(0, 15).map(n => (
                  <div key={n.id} onClick={() => { if (!n.read_at) markNotifRead(n.id); if (n.data?.link) window.location.href = n.data.link }} className={`p-3 border-b border-gray-50 dark:border-gray-700/50 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-all ${!n.read_at ? 'bg-amber-50/50 dark:bg-amber-900/10' : ''}`}>
                    <p className="text-xs font-bold text-gray-900 dark:text-white">{n.data?.title || 'إشعار'}</p>
                    <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{n.data?.message || ''}</p>
                    <p className="text-[10px] text-gray-400 mt-1">{new Date(n.created_at).toLocaleString('ar')}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {message && <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-bold flex items-center justify-between"><span>{message}</span><button onClick={() => setMessage(null)} className="text-emerald-500 hover:text-emerald-700 font-black text-lg">&times;</button></div>}
      {error && <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 font-bold flex items-center justify-between"><span>{error}</span><button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-black text-lg">&times;</button></div>}

      <div className="flex gap-2 flex-wrap">
        {tabs.map(t => (
          <button key={t.key} onClick={() => { setTab(t.key); setSelectedStore(null); setSearch(''); setFilter('all'); setPage(1) }} className={`px-4 py-2 rounded-xl font-bold text-sm transition-all ${tab === t.key ? 'bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 shadow-md' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50'}`}>
            <span className="ml-1">{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      {/* ═══ OVERVIEW ═══ */}
      {tab === 'overview' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <StatCard label="إجمالي المستخدمين" value={stats.total_users} color="blue" />
            <StatCard label="الصيدليات" value={stats.total_pharmacies} color="green" />
            <StatCard label="المذاخر" value={stats.total_drug_stores} color="amber" />
            <StatCard label="المتاجر" value={stats.total_stores} color="purple" />
            <StatCard label="الاشتراكات النشطة" value={stats.active_subscriptions} color="emerald" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <StatCard label="إجمالي الطلبات" value={stats.total_orders} color="indigo" />
            <StatCard label="طلبات مكتملة" value={stats.completed_orders} color="green" />
            <StatCard label="طلبات قيد الانتظار" value={stats.pending_orders} color="yellow" />
            <StatCard label="الإيرادات" value={`$${stats.total_revenue.toLocaleString()}`} color="emerald" />
            <StatCard label="متوسط التقييم" value={`${stats.avg_rating} ⭐`} color="amber" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <StatCard label="المنتجات" value={stats.total_products} color="cyan" />
            <StatCard label="العملاء" value={stats.total_clients} color="pink" />
            <StatCard label="التوصيلات" value={stats.total_deliveries} color="orange" />
            <StatCard label="رسائل الدعم" value={`${stats.open_support} مفتوحة`} color="red" />
            <StatCard label="طلبات الترقية" value={stats.pending_upgrade_requests} color="violet" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard label="المجهزين" value={stats.total_suppliers} color="amber" />
            <StatCard label="الكاشيرين" value={stats.total_cashiers} color="pink" />
            <StatCard label="العمال" value={stats.total_workers} color="gray" />
            <StatCard label="المندوبين" value={stats.total_captains} color="cyan" />
          </div>
        </div>
      )}

      {/* ═══ PHARMACIES ═══ */}
      {tab === 'pharmacies' && !selectedStore && (
        <DataTable
          title="الصيدليات"
          search={search} setSearch={setSearch}
          filter={filter} setFilter={setFilter}
          columns={['الاسم', 'البريد', 'الباقة', 'ينتهي', 'متبقي', 'المنتجات', 'الطلبات', 'العملاء', 'الحالة', 'إجراءات']}
          data={filterList(pharmacies).map(ph => {
            const sub = latestSub(ph)
            const info = subInfo(ph)
            return {
              key: ph.id,
              cells: [
                <span className="font-bold">{ph.name}</span>,
                <span dir="ltr">{ph.email}</span>,
                <span className="text-xs font-bold">{info.planName}</span>,
                <span className="text-xs">{info.endsAt !== '\u2014' ? new Date(info.endsAt).toLocaleDateString('ar') : '\u2014'}</span>,
                info.active ? <span className={`text-xs font-bold ${info.daysLeft <= 3 ? 'text-red-500' : info.daysLeft <= 7 ? 'text-amber-500' : 'text-emerald-600'}`}>{info.daysLeft} يوم</span> : <span className="text-xs text-gray-400">{'\u2014'}</span>,
                <span className="text-sm font-bold">{ph.products_count || 0}</span>,
                <span className="text-sm font-bold">{ph.pharmacy_orders_count || 0}</span>,
                <span className="text-sm font-bold">{ph.total_clients || 0}</span>,
                <div className="flex gap-1">
                  {ph.suspended_at && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">موقوف</span>}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${info.active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{info.active ? 'نشط' : info.status === 'cancelled' ? 'ملغي' : 'منتهي'}</span>
                </div>,
                <div className="flex gap-1 flex-wrap">
                  {sub && (info.active ? <button onClick={() => handleCancelSubscription(sub.id)} className="px-2 py-1 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600">{'\u0625\u0644\u063a\u0627\u0621'}</button> : <button onClick={() => handleReactivate(sub.id)} className="px-2 py-1 rounded-lg text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600">تفعيل</button>)}
                  {sub && <button onClick={() => { setChangePlanTarget(sub); setChangePlanId('') }} className="px-2 py-1 rounded-lg text-xs font-bold bg-blue-500 text-white hover:bg-blue-600">باقة</button>}
                  <button onClick={() => handleToggleSuspend(ph)} className={`px-2 py-1 rounded-lg text-xs font-bold ${ph.suspended_at ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}>{ph.suspended_at ? 'تفعيل' : 'إيقاف'}</button>
                  <button onClick={() => handleDeleteUser(ph)} className="px-2 py-1 rounded-lg text-xs font-bold bg-gray-500 text-white hover:bg-gray-600">حذف</button>
                </div>,
              ],
            }
          })}
          emptyMsg="لا توجد صيدليات"
          />
      )}

      {/* ═══ DRUG STORES ═══ */}
      {tab === 'drugstores' && !selectedStore && (
        <DataTable
          title="المذاخر"
          search={search} setSearch={setSearch}
          filter={filter} setFilter={setFilter}
          columns={['الاسم', 'البريد', 'الباقة', 'المنتجات', 'الطلبات', 'المبلغ', 'الحسابات', 'التقييمات', 'الحالة', 'إجراءات']}
          data={filterList(drugStores).map(ds => {
            const sub = latestSub(ds)
            const info = subInfo(sub)
            return {
              key: ds.id,
              cells: [
                <span className="font-bold">{ds.name}</span>,
                <span dir="ltr">{ds.email}</span>,
                <span className="text-xs font-bold">{info.planName}</span>,
                <span className="text-sm font-bold">{ds.products_count || 0}</span>,
                <span className="text-sm font-bold">{ds.drug_store_orders_count || 0}</span>,
                <span className="text-sm font-bold text-emerald-700">${(ds.total_orders_amount || 0).toLocaleString()}</span>,
                <button onClick={() => viewStoreAccounts(ds.id)} className="px-3 py-1 rounded-lg text-xs font-bold bg-indigo-500 text-white hover:bg-indigo-600">{ds.subordinates_count || 0} حساب</button>,
                <span className="text-sm">{ds.marketplace_listings_count || 0}</span>,
                <div className="flex gap-1">
                  {ds.suspended_at && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">موقوف</span>}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${info.active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{info.active ? 'نشط' : 'منتهي'}</span>
                </div>,
                <div className="flex gap-1 flex-wrap">
                  {sub && (info.active ? <button onClick={() => handleCancelSubscription(sub.id)} className="px-2 py-1 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600">إلغاء</button> : <button onClick={() => handleReactivate(sub.id)} className="px-2 py-1 rounded-lg text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600">تفعيل</button>)}
                  {sub && <button onClick={() => { setChangePlanTarget(sub); setChangePlanId('') }} className="px-2 py-1 rounded-lg text-xs font-bold bg-blue-500 text-white hover:bg-blue-600">باقة</button>}
                  <button onClick={() => handleToggleSuspend(ds)} className={`px-2 py-1 rounded-lg text-xs font-bold ${ds.suspended_at ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}>{ds.suspended_at ? 'تفعيل' : 'إيقاف'}</button>
                  <button onClick={() => handleDeleteUser(ds)} className="px-2 py-1 rounded-lg text-xs font-bold bg-gray-500 text-white hover:bg-gray-600">حذف</button>
                </div>,
              ],
            }
          })}
          emptyMsg="لا توجد مذاخر"
        />
      )}

      {/* ═══ DRUG STORE ACCOUNTS ═══ */}
      {tab === 'drugstores' && selectedStore && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button onClick={() => { setSelectedStore(null); setStoreAccounts([]) }} className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-bold text-sm hover:bg-gray-200">&larr; رجوع</button>
            <h2 className="text-xl font-black text-gray-900 dark:text-white">{selectedStore.name}</h2>
            <span className="text-sm text-gray-500" dir="ltr">{selectedStore.email}</span>
          </div>
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-gray-50 dark:bg-gray-700 rounded-xl p-4 text-center"><p className="text-2xl font-black text-gray-900 dark:text-white">{storeAccounts.length}</p><p className="text-xs text-gray-500 font-bold">إجمالي الحسابات</p></div>
              <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-4 text-center"><p className="text-2xl font-black text-amber-700">{storeAccounts.filter(a => a.role === 'supplier').length}</p><p className="text-xs text-gray-500 font-bold">مجهزين</p></div>
              <div className="bg-pink-50 dark:bg-pink-900/20 rounded-xl p-4 text-center"><p className="text-2xl font-black text-pink-700">{storeAccounts.filter(a => a.role === 'cashier').length}</p><p className="text-xs text-gray-500 font-bold">كاشيرين</p></div>
              <div className="bg-cyan-50 dark:bg-cyan-900/20 rounded-xl p-4 text-center"><p className="text-2xl font-black text-cyan-700">{storeAccounts.filter(a => a.role === 'captain').length}</p><p className="text-xs text-gray-500 font-bold">مندوبين</p></div>
            </div>
          </div>
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700"><tr>
                  <th className="px-4 py-3 font-black text-gray-500 text-xs">الاسم</th>
                  <th className="px-4 py-3 font-black text-gray-500 text-xs">البريد</th>
                  <th className="px-4 py-3 font-black text-gray-500 text-xs">الدور</th>
                  <th className="px-4 py-3 font-black text-gray-500 text-xs">الحالة</th>
                  <th className="px-4 py-3 font-black text-gray-500 text-xs">إجراءات</th>
                </tr></thead>
                <tbody>
                  {storeLoading ? <tr><td colSpan="5" className="p-8 text-center"><div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" /></td></tr> :
                  storeAccounts.length === 0 ? <tr><td colSpan="5" className="p-8 text-center text-gray-400 font-bold">لا توجد حسابات مرتبطة</td></tr> :
                  storeAccounts.map(a => (
                    <tr key={a.id} className="border-t border-gray-100 dark:border-gray-700 hover:bg-gray-50">
                      <td className="px-4 py-3 font-bold">{a.name}</td>
                      <td className="px-4 py-3" dir="ltr">{a.email}</td>
                      <td className="px-4 py-3"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${roleColors[a.role] || 'bg-gray-100 text-gray-700'}`}>{roleLabels[a.role] || a.role}</span></td>
                      <td className="px-4 py-3"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${a.suspended_at ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{a.suspended_at ? 'موقوف' : 'نشط'}</span></td>
                      <td className="px-4 py-3 flex gap-1">
                        <button onClick={() => handleToggleSuspend(a)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${a.suspended_at ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}>{a.suspended_at ? 'تفعيل' : 'إيقاف'}</button>
                        <button onClick={() => handleDeleteUser(a)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gray-500 text-white hover:bg-gray-600">حذف</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══ STORES ═══ */}
      {tab === 'stores' && (
        <DataTable
          title="المتاجر"
          search={search} setSearch={setSearch}
          filter={filter} setFilter={setFilter}
          columns={['الاسم', 'البريد', 'الباقة', 'ينتهي', 'متبقي', 'الحالة', 'إجراءات']}
          data={filterList(stores).map(s => {
            const sub = latestSub(s)
            const info = subInfo(sub)
            return {
              key: s.id,
              cells: [
                <span className="font-bold">{s.name}</span>,
                <span dir="ltr">{s.email}</span>,
                <span className="text-xs font-bold">{info.planName}</span>,
                <span className="text-xs">{info.endsAt !== '\u2014' ? new Date(info.endsAt).toLocaleDateString('ar') : '\u2014'}</span>,
                info.active ? <span className={`text-xs font-bold ${info.daysLeft <= 3 ? 'text-red-500' : info.daysLeft <= 7 ? 'text-amber-500' : 'text-emerald-600'}`}>{info.daysLeft} يوم</span> : <span className="text-xs text-gray-400">{'\u2014'}</span>,
                <div className="flex gap-1">
                  {s.suspended_at && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">موقوف</span>}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${info.active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{info.active ? 'نشط' : 'منتهي'}</span>
                </div>,
                <div className="flex gap-1 flex-wrap">
                  {sub && (info.active ? <button onClick={() => handleCancelSubscription(sub.id)} className="px-2 py-1 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600">{'\u0625\u0644\u063a\u0627\u0621'}</button> : <button onClick={() => handleReactivate(sub.id)} className="px-2 py-1 rounded-lg text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600">تفعيل</button>)}
                  {sub && <button onClick={() => { setChangePlanTarget(sub); setChangePlanId('') }} className="px-2 py-1 rounded-lg text-xs font-bold bg-blue-500 text-white hover:bg-blue-600">باقة</button>}
                  <button onClick={() => handleToggleSuspend(s)} className={`px-2 py-1 rounded-lg text-xs font-bold ${s.suspended_at ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}>{s.suspended_at ? 'تفعيل' : 'إيقاف'}</button>
                  <button onClick={() => handleDeleteUser(s)} className="px-2 py-1 rounded-lg text-xs font-bold bg-gray-500 text-white hover:bg-gray-600">حذف</button>
                </div>,
              ],
            }
          })}
          emptyMsg="لا توجد متاجر"
        />
      )}

      {/* ═══ ORDERS ═══ */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-4 flex gap-2 flex-wrap">
            {['all', 'pending', 'accepted', 'preparing', 'completed', 'cancelled', 'returned'].map(s => (
              <button key={s} onClick={() => { setOrderFilter(s); setPage(1) }} className={`px-3 py-2 rounded-xl text-xs font-bold ${orderFilter === s ? 'bg-amber-500 text-gray-900' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200'}`}>
                {s === 'all' ? 'الكل' : statusLabels[s] || s}
              </button>
            ))}
          </div>
          <DataTable
            title="الطلبات"
            columns={['#', 'الصيدلة', 'المذخر', 'المبلغ', 'الحالة', 'التاريخ']}
            data={(orders.data || []).map(o => ({ key: o.id, cells: [
              <span className="font-bold">#{o.id}</span>,
              <span className="text-sm">{o.pharmacy?.name || '—'}</span>,
              <span className="text-sm">{o.drugStore?.name || '—'}</span>,
              <span className="text-sm font-bold text-emerald-700">${parseFloat(o.total_amount || 0).toFixed(2)}</span>,
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${statusColors[o.status] || 'bg-gray-100 text-gray-500'}`}>{statusLabels[o.status] || o.status}</span>,
              <span className="text-xs">{new Date(o.created_at).toLocaleDateString('ar')}</span>,
            ]}))}
            pagination={orders} page={page} setPage={setPage}
            emptyMsg="لا توجد طلبات"
          />
        </div>
      )}

      {/* ═══ PRODUCTS ═══ */}
      {tab === 'products' && (
        <DataTable
          title="المنتجات"
          search={search} setSearch={setSearch}
          columns={['الاسم', 'الاسم العلمي', 'السعر', 'الكمية', 'الباركود', 'الصاحب', 'تاريخ الانتهاء']}
          data={(products.data || []).map(p => ({ key: p.id, cells: [
            <span className="font-bold">{p.name}</span>,
            <span className="text-sm text-gray-500">{p.scientific_name || '—'}</span>,
            <span className="text-sm font-bold">${parseFloat(p.price || 0).toFixed(2)}</span>,
            <span className={`text-sm font-bold ${p.quantity <= 10 ? 'text-red-500' : ''}`}>{p.quantity}</span>,
            <span className="text-xs" dir="ltr">{p.barcode || '—'}</span>,
            <span className="text-sm">{p.user?.name || '—'}</span>,
            <span className="text-xs">{p.expiry_date ? new Date(p.expiry_date).toLocaleDateString('ar') : '—'}</span>,
          ]}))}
          pagination={products} page={page} setPage={setPage}
          emptyMsg="لا توجد منتجات"
        />
      )}

      {/* ═══ CLIENTS ═══ */}
      {tab === 'clients' && (
        <DataTable
          title="العملاء"
          columns={['الاسم', 'البريد', 'الهاتف', 'المدينة', 'النوع', 'الدين']}
          data={(clients.data || []).map(c => ({ key: c.id, cells: [
            <span className="font-bold">{c.name}</span>,
            <span className="text-sm" dir="ltr">{c.email || '—'}</span>,
            <span className="text-sm" dir="ltr">{c.phone || '—'}</span>,
            <span className="text-sm">{c.user?.name || '—'}</span>,
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.tier === 'VIP' ? 'bg-purple-100 text-purple-700' : c.tier === 'Gold' ? 'bg-yellow-100 text-yellow-700' : c.tier === 'Silver' ? 'bg-gray-200 text-gray-600' : 'bg-gray-100 text-gray-500'}`}>{c.tier}</span>,
            <span className="text-sm font-bold text-red-600">${parseFloat(c.current_debt || 0).toFixed(2)}</span>,
          ]}))}
          pagination={clients} page={page} setPage={setPage}
          emptyMsg="لا يوجد عملاء"
        />
      )}

      {/* ═══ DELIVERIES ═══ */}
      {tab === 'deliveries' && (
        <DataTable
          title="التوصيلات"
          columns={['#', 'الطلب', 'السائق', 'الهاتف', 'الحالة', 'التاريخ']}
          data={(deliveries.data || []).map(d => ({ key: d.id, cells: [
            <span className="font-bold">#{d.id}</span>,
            <span className="text-sm">#{d.order_id}</span>,
            <span className="text-sm">{d.driver_name || d.driver?.name || '—'}</span>,
            <span className="text-sm" dir="ltr">{d.driver_phone || '—'}</span>,
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${d.status === 'delivered' ? 'bg-green-100 text-green-700' : d.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : 'bg-blue-100 text-blue-700'}`}>{d.status === 'delivered' ? 'تم التوصيل' : d.status === 'pending' ? 'قيد الانتظار' : d.status}</span>,
            <span className="text-xs">{new Date(d.created_at).toLocaleDateString('ar')}</span>,
          ]}))}
          pagination={deliveries} page={page} setPage={setPage}
          emptyMsg="لا توجد توصيلات"
        />
      )}

      {/* ═══ RATINGS ═══ */}
      {tab === 'ratings' && (
        <DataTable
          title="التقييمات"
          columns={['المستخدم', 'المذخر', 'التقييم', 'المراجعة', 'التاريخ']}
          data={(ratings.data || []).map(r => ({ key: r.id, cells: [
            <span className="font-bold">{r.user?.name || '—'}</span>,
            <span className="text-sm">{r.drugStore?.name || '—'}</span>,
            <span className="text-sm font-bold text-amber-600">{'⭐'.repeat(r.rating)} ({r.rating})</span>,
            <span className="text-sm text-gray-500 max-w-[200px] truncate">{r.review || '—'}</span>,
            <span className="text-xs">{new Date(r.created_at).toLocaleDateString('ar')}</span>,
          ]}))}
          pagination={ratings} page={page} setPage={setPage}
          emptyMsg="لا توجد تقييمات"
        />
      )}

      {/* ═══ SUPPORT ═══ */}
      {tab === 'support' && (
        <DataTable
          title="رسائل الدعم"
          columns={['المستخدم', 'الموضوع', 'الرسالة', 'الحالة', 'الرد', 'التاريخ', 'إجراء']}
          data={(support.data || []).map(s => ({ key: s.id, cells: [
            <span className="font-bold">{s.user?.name || '—'}</span>,
            <span className="text-sm font-bold">{s.subject}</span>,
            <span className="text-sm text-gray-500 max-w-[150px] truncate">{s.message}</span>,
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${s.status === 'open' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'}`}>{s.status === 'open' ? 'مفتوح' : 'تم الرد'}</span>,
            <span className="text-sm max-w-[150px] truncate">{s.reply || '—'}</span>,
            <span className="text-xs">{new Date(s.created_at).toLocaleDateString('ar')}</span>,
            !s.reply && <button onClick={() => { setReplyTarget(s); setReplyText('') }} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-500 text-white hover:bg-blue-600">رد</button>,
          ]}))}
          pagination={support} page={page} setPage={setPage}
          emptyMsg="لا توجد رسائل"
        />
      )}

      {/* ═══ UPGRADE REQUESTS ═══ */}
      {tab === 'upgrades' && (
        <DataTable
          title="طلبات الترقية"
          columns={['المستخدم', 'اسم الصيدلية', 'الجوال', 'الباقة', 'الحالة', 'التاريخ', 'إجراءات']}
          data={(upgrades.data || []).map(u => ({ key: u.id, cells: [
            <span className="font-bold">{u.user?.name || '—'}</span>,
            <span className="text-sm">{u.store_name || u.user?.store_name || '—'}</span>,
            <span className="text-sm" dir="ltr">{u.phone || u.user?.phone || '—'}</span>,
            <span className="text-sm">{u.plan === 'enterprise' ? 'المؤسساتي' : u.plan === 'pro' ? 'الاحترافي' : 'الأساسي'}</span>,
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${u.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : u.status === 'accepted' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{u.status === 'pending' ? 'قيد المراجعة' : u.status === 'accepted' ? 'مقبول' : 'مرفوض'}</span>,
            <span className="text-xs">{new Date(u.created_at).toLocaleDateString('ar')}</span>,
            u.status === 'pending' ? (
              <div className="flex gap-1">
                <button onClick={async () => { try { const r = await axios.post(`/admin/upgrade-requests/${u.id}/approve`); showMsg(r.data.message); fetchTabData('upgrades') } catch(e) { showErr(e.response?.data?.message || 'فشلت العملية') } }} className="px-3 py-1 bg-green-500 text-white text-xs font-bold rounded-lg hover:bg-green-600 transition-all">تحويل لصيدلية</button>
                <button onClick={async () => { try { const r = await axios.post(`/admin/upgrade-requests/${u.id}/cancel`); showMsg(r.data.message); fetchTabData('upgrades') } catch(e) { showErr(e.response?.data?.message || 'فشلت العملية') } }} className="px-3 py-1 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 transition-all">رفض</button>
              </div>
            ) : <span className="text-xs text-gray-400">—</span>,
          ]}))}
          pagination={upgrades} page={page} setPage={setPage}
          emptyMsg="لا توجد طلبات"
        />
      )}

      {/* ═══ MODALS ═══ */}
      {changePlanTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setChangePlanTarget(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">تغيير الباقة</h3>
              <button onClick={() => setChangePlanTarget(null)} className="text-gray-400 hover:text-gray-600 font-black text-xl">&times;</button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-gray-600 dark:text-gray-300">الباقة الحالية: <span className="font-bold text-gray-900 dark:text-white">{changePlanTarget.plan?.name || '—'}</span></p>
              <div className="space-y-2">
                {plans.map(p => (
                  <button key={p.id} onClick={() => setChangePlanId(p.id)} className={`w-full p-3 rounded-xl text-right border-2 transition-all ${changePlanId == p.id ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20' : 'border-gray-200 dark:border-gray-700 hover:border-amber-200'}`}>
                    <div className="flex items-center justify-between">
                      <div><p className="font-bold text-gray-900 dark:text-white">{p.name}</p><p className="text-xs text-gray-500">{p.duration_days} يوم | {p.max_products ? `${p.max_products} منتج` : 'غير محدود'}</p></div>
                      <span className="text-lg font-black text-amber-600">{p.price === 0 ? 'مجاني' : `$${p.price}`}</span>
                    </div>
                  </button>
                ))}
              </div>
              <button onClick={() => handleChangePlan(changePlanTarget.id)} disabled={!changePlanId} className="w-full py-3 bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 rounded-xl font-bold hover:shadow-lg transition-all disabled:opacity-50">تغيير الباقة</button>
            </div>
          </div>
        </div>
      )}

      {replyTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setReplyTarget(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">رد على: {replyTarget.subject}</h3>
              <button onClick={() => setReplyTarget(null)} className="text-gray-400 hover:text-gray-600 font-black text-xl">&times;</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-gray-50 dark:bg-gray-700 rounded-xl p-4">
                <p className="text-xs text-gray-500 font-bold mb-1">رسالة {replyTarget.user?.name}:</p>
                <p className="text-sm text-gray-700 dark:text-gray-300">{replyTarget.message}</p>
              </div>
              <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} rows={4} placeholder="اكتب ردك هنا..." className="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none" />
              <button onClick={handleReply} disabled={!replyText.trim()} className="w-full py-3 bg-gradient-to-r from-amber-500 to-yellow-600 text-gray-900 rounded-xl font-bold hover:shadow-lg transition-all disabled:opacity-50">إرسال الرد</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, color }) {
  const colors = { blue: 'from-blue-500 to-blue-600', green: 'from-green-500 to-green-600', amber: 'from-amber-500 to-yellow-600', emerald: 'from-emerald-500 to-emerald-600', purple: 'from-purple-500 to-purple-600', indigo: 'from-indigo-500 to-indigo-600', yellow: 'from-yellow-400 to-yellow-500', cyan: 'from-cyan-500 to-cyan-600', pink: 'from-pink-500 to-pink-600', orange: 'from-orange-500 to-orange-600', red: 'from-red-500 to-red-600', violet: 'from-violet-500 to-violet-600', gray: 'from-gray-500 to-gray-600' }
  return (
    <div className={`bg-gradient-to-r ${colors[color] || colors.blue} rounded-2xl p-4 text-white shadow-lg`}>
      <p className="text-2xl font-black">{value}</p>
      <p className="text-xs font-bold opacity-90 mt-1">{label}</p>
    </div>
  )
}

function DataTable({ title, search, setSearch, filter, setFilter, columns, data, emptyMsg, pagination, page, setPage }) {
  return (
    <div className="space-y-4">
      {(setSearch || setFilter) && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-4 flex gap-3 flex-wrap items-center">
          {setSearch && <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث..." className="flex-1 min-w-[200px] px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />}
          {setFilter && (
            <div className="flex gap-1.5">
              {[{ key: 'all', label: 'الكل' }, { key: 'active', label: 'نشط' }, { key: 'expired', label: 'منتهي' }, { key: 'suspended', label: 'موقوف' }].map(f => (
                <button key={f.key} onClick={() => setFilter(f.key)} className={`px-3 py-2 rounded-xl text-xs font-bold ${filter === f.key ? 'bg-amber-500 text-gray-900' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200'}`}>{f.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-gray-50 dark:bg-gray-700">
              <tr>{columns.map((c, i) => <th key={i} className="px-4 py-3 font-black text-gray-500 dark:text-gray-300 text-xs">{c}</th>)}</tr>
            </thead>
            <tbody>
              {data.length === 0 ? <tr><td colSpan={columns.length} className="p-8 text-center text-gray-400 font-bold">{emptyMsg}</td></tr> :
              data.map(item => (
                <tr key={item.key} className="border-t border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors">
                  {item.cells.map((cell, i) => <td key={i} className="px-4 py-3">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pagination && pagination.last_page > 1 && (
          <div className="p-4 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
            <span className="text-xs text-gray-500">صف {pagination.current_page} من {pagination.last_page} | إجمالي: {pagination.total}</span>
            <div className="flex gap-1">
              <button onClick={() => setPage(Math.max(1, (page || 1) - 1))} disabled={!pagination.prev_page_url} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gray-100 dark:bg-gray-700 disabled:opacity-40 hover:bg-gray-200">السابق</button>
              <button onClick={() => setPage(Math.min(pagination.last_page, (page || 1) + 1))} disabled={!pagination.next_page_url} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gray-100 dark:bg-gray-700 disabled:opacity-40 hover:bg-gray-200">التالي</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default AdminDashboard
