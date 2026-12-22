import PharmacyAlerts from './PharmacyAlerts'
import ProfitLookup from './ProfitLookup'
import { useState, useEffect, useRef } from 'react'
import api from '../axios.js'
import { Link } from 'react-router-dom'

const TABS = [
  { id: 'all', label: 'الكل' },
  { id: 'available', label: 'متوفر' },
  { id: 'low', label: 'منخفض' },
  { id: 'expiring', label: 'قرب الانتهاء' },
  { id: 'expired', label: 'منتهي' },
]

export default function PharmacyInventory() {
  const [items, setItems] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({ retail_price: '', minimum_stock_threshold: '' })
  const [message, setMessage] = useState('')
  const [showAddModal, setShowAddModal] = useState(false)
  const [showImageModal, setShowImageModal] = useState(false)

  const [productSearch, setProductSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [addForm, setAddForm] = useState({ quantity: 1, batch_number: '', expiry_date: '', cost_price: '', retail_price: '', minimum_stock_threshold: 10 })
  const [defaultProfitPercent, setDefaultProfitPercent] = useState(() => {
    const value = Number(localStorage.getItem('pharmacy_profit_markup'))
    return Number.isFinite(value) && value >= 0 && value <= 500 ? value : 20
  })
  const [retailPriceEdited, setRetailPriceEdited] = useState(false)

  useEffect(() => {
    api.get('/user/profile').then(({ data }) => {
      const value = Number(data?.user?.default_profit_markup)
      if (Number.isFinite(value) && value >= 0 && value <= 500) {
        setDefaultProfitPercent(value)
        localStorage.setItem('pharmacy_profit_markup', String(value))
      }
    }).catch(() => {})
  }, [])
  const [adding, setAdding] = useState(false)

  const [imageFile, setImageFile] = useState(null)
  const [imageProcessing, setImageProcessing] = useState(false)
  const [ocrResults, setOcrResults] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const fileInputRef = useRef(null)

  const [unitModalFor, setUnitModalFor] = useState(null)
  const [units, setUnits] = useState([])
  const [unitForm, setUnitForm] = useState({ name: '', multiplier: '', is_default: false })
  const [unitsLoading, setUnitsLoading] = useState(false)
  const [editingUnitId, setEditingUnitId] = useState(null)

  useEffect(() => { fetchItems(); fetchStats() }, [])

  const fetchItems = async () => {
    setLoading(true)
    try {
      const params = { search, per_page: 200 }
      if (tab === 'low') params.low_stock = true
      if (tab === 'expiring') params.expiring = 3
      const res = await api.get('/pharmacy/inventory', { params })
      setItems(res.data?.data || res.data || [])
    } catch { setItems([]) }
    finally { setLoading(false) }
  }

  const getClientStatus = (item) => {
    const qty = item.stock_quantity ?? 0
    const min = item.minimum_stock_threshold ?? 0
    const exp = item.expiry_date ? new Date(item.expiry_date).getTime() : null
    const now = Date.now()
    const days = exp !== null ? Math.ceil((exp - now) / 86400000) : null
    if (exp !== null && days < 0) return 'expired'
    if (exp !== null && days <= 90) return 'expiring'
    if (qty <= 0 || qty <= (min > 0 ? min : 0)) return 'low'
    return 'available'
  }

  const visibleItems = (() => {
    if (tab !== 'available' && tab !== 'expired') return items
    return items.filter((i) => getClientStatus(i) === tab)
  })()

  const fetchStats = async () => {
    try {
      const res = await api.get('/pharmacy/inventory/stats')
      setStats(res.data)
    } catch {}
  }

  useEffect(() => { fetchItems() }, [tab])

  const handleSearch = (e) => {
    e.preventDefault(); fetchItems()
  }

  const startEdit = (item) => {
    const prod = item.product || {}
    setEditing(item.id)
    setEditForm({
      retail_price: item.retail_price || '',
      cost_price: item.cost_price || '',
      stock_quantity: item.stock_quantity || '',
      batch_number: item.batch_number || '',
      expiry_date: item.expiry_date || '',
      minimum_stock_threshold: item.minimum_stock_threshold || '',
      barcode: prod.barcode || '',
    })
    setMessage('')
  }

  const saveEdit = async (id) => {
    try {
      await api.put(`/pharmacy/inventory/${id}`, editForm)
      setMessage('✅ تم الحفظ.')
      setEditing(null)
      fetchItems(); fetchStats()
    } catch { setMessage('❌ فشل الحفظ.') }
  }

  const searchProducts = async (q) => {
    if (!q || q.length < 2) { setSearchResults([]); return }
    try {
      const res = await api.get('/pharmacy/inventory/available-products', { params: { q } })
      setSearchResults(res.data || [])
    } catch { setSearchResults([]) }
  }

  useEffect(() => {
    const timer = setTimeout(() => searchProducts(productSearch), 300)
    return () => clearTimeout(timer)
  }, [productSearch])

  const selectProduct = (product) => {
    setSelectedProduct(product)
    setProductSearch(`${product.name} (${product.scientific_name || ''})`)
    setSearchResults([])
    setAddForm((prev) => ({
      ...prev,
      cost_price: product.price || '',
      retail_price: product.price ? (Number(product.price) * (1 + defaultProfitPercent / 100)).toFixed(2) : '',
    }))
    setRetailPriceEdited(false)
  }

  const addToInventory = async () => {
    if (!selectedProduct) { setMessage('❌ اختر منتج أولاً.'); return }
    setAdding(true); setMessage('')
    try {
      await api.post('/pharmacy/inventory/add', {
        product_id: selectedProduct.id,
        quantity: parseInt(addForm.quantity) || 1,
        batch_number: addForm.batch_number || undefined,
        expiry_date: addForm.expiry_date || undefined,
        cost_price: parseFloat(addForm.cost_price) || 0,
        retail_price: parseFloat(addForm.retail_price) || 0,
        minimum_stock_threshold: parseInt(addForm.minimum_stock_threshold) || 10,
      })
      setMessage(`✅ تم إضافة ${selectedProduct.name} للمخزون.`)
      setShowAddModal(false)
      setSelectedProduct(null)
      setProductSearch('')
      setAddForm({ quantity: 1, batch_number: '', expiry_date: '', cost_price: '', retail_price: '', minimum_stock_threshold: 10 })
      setRetailPriceEdited(false)
      fetchItems(); fetchStats()
    } catch (err) {
      setMessage(`❌ ${err.response?.data?.message || 'فشل الإضافة.'}`)
    } finally { setAdding(false) }
  }

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
    setOcrResults(null)
  }

  const processImage = async () => {
    if (!imageFile) return
    setImageProcessing(true); setMessage('')
    try {
      const form = new FormData()
      form.append('image', imageFile)
      form.append('default_cost_price', '0')
      form.append('default_retail_price', '0')
      const res = await api.post('/pharmacy/inventory/add-from-image', form, { timeout: 240000 })
      setOcrResults(res.data)
      setMessage(`✅ ${res.data.message}`)
      fetchItems(); fetchStats()
    } catch (err) {
      setMessage(`❌ ${err.response?.data?.message || 'فشل معالجة الصورة.'} (يمكنك المحاولة مرة أخرى أو إضافة المنتجات يدوياً)`)
    } finally { setImageProcessing(false) }
  }

  const openUnitsModal = async (item) => {
    const productId = item.product_id ?? item.product?.id
    if (!productId) return
    setUnitModalFor(item)
    setUnitForm({ name: '', multiplier: '', is_default: false })
    setEditingUnitId(null)
    setUnitsLoading(true)
    try {
      const res = await api.get(`/products/${productId}/units`)
      setUnits(Array.isArray(res.data) ? res.data : [])
    } catch { setUnits([]) }
    finally { setUnitsLoading(false) }
  }

  const saveUnit = async () => {
    const productId = unitModalFor?.product_id ?? unitModalFor?.product?.id
    if (!productId || !unitForm.name.trim() || !unitForm.multiplier) return
    try {
      const payload = {
        name: unitForm.name.trim(),
        multiplier: parseFloat(unitForm.multiplier),
        is_default: unitForm.is_default,
      }
      if (editingUnitId) {
        await api.put(`/products/${productId}/units/${editingUnitId}`, payload)
      } else {
        await api.post(`/products/${productId}/units`, payload)
      }
      setMessage('✅ تم حفظ الوحدة.')
      setUnitForm({ name: '', multiplier: '', is_default: false })
      setEditingUnitId(null)
      openUnitsModal(unitModalFor)
    } catch (err) {
      setMessage(`❌ ${err.response?.data?.message || 'فشل حفظ الوحدة.'}`)
    }
  }

  const deleteUnit = async (unit) => {
    const productId = unitModalFor?.product_id ?? unitModalFor?.product?.id
    if (!productId) return
    if (!window.confirm(`حذف الوحدة "${unit.name}"؟`)) return
    try {
      await api.delete(`/products/${productId}/units/${unit.id}`)
      setMessage('✅ تم حذف الوحدة.')
      openUnitsModal(unitModalFor)
    } catch (err) {
      setMessage(`❌ ${err.response?.data?.message || 'فشل حذف الوحدة.'}`)
    }
  }

  const getExpiryMeta = (dateStr) => {
    if (!dateStr) return { label: '—', cls: '', badge: '' }
    const now = Date.now()
    const exp = new Date(dateStr).getTime()
    const diff = exp - now
    const days = Math.ceil(diff / 86400000)
    if (days < 0) return { label: `${dateStr} (منتهي)`, cls: 'text-red-600 dark:text-red-400', badge: 'badge-danger' }
    if (days <= 30) return { label: dateStr, cls: 'text-red-600 dark:text-red-400 font-bold', badge: 'badge-danger' }
    if (days <= 90) return { label: dateStr, cls: 'text-amber-600 dark:text-amber-400 font-semibold', badge: 'badge-warning' }
    return { label: dateStr, cls: 'text-gray-600 dark:text-gray-400', badge: '' }
  }

  const getStockMeta = (qty, min) => {
    if (qty <= 0) return { cls: 'text-red-600 dark:text-red-400 font-bold', badge: 'badge-danger', text: 'نفذ' }
    if (qty <= min) return { cls: 'text-amber-600 dark:text-amber-400 font-bold', badge: 'badge-warning', text: 'منخفض' }
    return { cls: 'text-success-700 dark:text-success-400 font-semibold', badge: 'badge-success', text: 'متوفر' }
  }

  return (
    <div className="space-y-6">
      {JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || 'null')?.role === 'pharmacy' && <ProfitLookup />}
      <PharmacyAlerts />
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center text-accent-600 dark:text-accent-400 text-lg">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">المخزون الصيدلاني</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">إدارة ومتابعة مخزون المنتجات</p>
          </div>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button onClick={() => setShowImageModal(true)} className="btn btn-md bg-accent-100 dark:bg-accent-900/30 text-accent-700 dark:text-accent-300 hover:bg-accent-200 dark:hover:bg-accent-900/50 flex-1 sm:flex-none">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            إضافة بصورة
          </button>
          <button onClick={() => setShowAddModal(true)} className="btn btn-primary btn-md flex-1 sm:flex-none">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
            إضافة منتج
          </button>
        </div>
      </div>

      {/* Message */}
      {message && (
        <div className={`flex items-center gap-2 p-3 rounded-xl text-sm font-semibold ${
          message.includes('✅')
            ? 'bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 text-success-700 dark:text-success-300'
            : message.includes('❌')
            ? 'bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
            : 'bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
        }`}>
          <span className="flex-1">{message}</span>
          {message.startsWith('✅ تم إضافة ') && <Link to="/pharmacy/pos" className="btn-primary btn-sm">بيع الآن</Link>}
        </div>
      )}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          <div className="card-pad text-center group hover:shadow-elevated transition-shadow duration-200">
            <div className="w-10 h-10 rounded-xl bg-accent-100 dark:bg-accent-900/30 flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-accent-600 dark:text-accent-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
            </div>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{stats.total_items}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">إجمالي القطع</div>
          </div>
          <div className="card-pad text-center group hover:shadow-elevated transition-shadow duration-200">
            <div className="w-10 h-10 rounded-xl bg-success-100 dark:bg-success-900/30 flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-success-600 dark:text-success-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{stats.total_products}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">المنتجات</div>
          </div>
          <div className="card-pad text-center group hover:shadow-elevated transition-shadow duration-200">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">{stats.low_stock_count}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">مخزون منخفض</div>
          </div>
          <div className="card-pad text-center group hover:shadow-elevated transition-shadow duration-200">
            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <div className="text-2xl font-bold text-red-600 dark:text-red-400">{stats.expiring_count}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">قرب الانتهاء</div>
          </div>
        </div>
      )}

      {/* Filters & Table */}
      <div className="card-pad">
        <form onSubmit={handleSearch} className="flex gap-2 mb-4">
          <div className="relative flex-1 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم / الباركود..."
              className="input pl-4 pr-10"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-md shrink-0">بحث</button>
        </form>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-gray-100 dark:bg-gray-900/60 rounded-xl mb-4 max-w-full overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                tab === t.id
                  ? 'bg-white dark:bg-gray-700 text-accent-600 dark:text-accent-400 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >{t.label}</button>
          ))}
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-10 h-10 border-4 border-accent-200 dark:border-accent-800 border-t-accent-600 dark:border-t-accent-400 rounded-full animate-spin"></div>
            <span className="text-sm text-gray-500 dark:text-gray-400">جاري تحميل المخزون...</span>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
            </div>
            <p className="text-gray-500 dark:text-gray-400 text-sm">لا توجد منتجات في المخزون</p>
            <button onClick={() => setShowAddModal(true)} className="btn btn-primary btn-sm">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
              أضف منتج الآن
            </button>
          </div>
        ) : (
          <>
            {/* Summary line */}
            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs text-gray-500 dark:text-gray-400">
              <span className="font-semibold text-gray-700 dark:text-gray-300">{visibleItems.length} منتج</span>
              <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span>
              <span>{visibleItems.reduce((s, i) => s + (i.stock_quantity || 0), 0).toLocaleString()} قطعة</span>
              <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span>
              <span>{visibleItems.filter(i => getClientStatus(i) === 'low').length} منخفض</span>
              <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span>
              <span>{visibleItems.filter(i => getClientStatus(i) === 'expiring').length} قرب الانتهاء</span>
              <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span>
              <span className="text-red-600 dark:text-red-400">{visibleItems.filter(i => getClientStatus(i) === 'expired').length} منتهي</span>
            </div>

            <div className="table-wrap hidden md:block">
              <table className="table">
                <thead>
                  <tr>
                    <th className="text-right">المنتج</th>
                    <th className="hidden md:table-cell text-right">الباركود</th>
                    <th className="text-center">الكمية</th>
                    <th className="hidden lg:table-cell text-center">التشغيلة</th>
                    <th className="hidden sm:table-cell text-center">انتهاء الصلاحية</th>
                    <th className="hidden md:table-cell text-center">سعر الشراء</th>
                    <th className="text-center">سعر البيع</th>
                    <th className="hidden lg:table-cell text-center">الربح</th>
                    <th className="hidden md:table-cell text-center">الحد الأدنى</th>
                    <th className="text-center">الحالة</th>
                    <th className="text-center">تعديل</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const prod = item.product || {}
                    const lowStock = item.stock_quantity <= item.minimum_stock_threshold
                    const expiry = getExpiryMeta(item.expiry_date)
                    const stock = getStockMeta(item.stock_quantity, item.minimum_stock_threshold)
                    const clientStatus = getClientStatus(item)
                    const profit = item.retail_price && item.cost_price
                      ? (item.retail_price - item.cost_price).toFixed(2)
                      : null
                    const profitPositive = profit && parseFloat(profit) > 0

                    return (
                      <tr key={item.id}>
                        {/* Product name */}
                        <td>
                          <div className="font-semibold text-gray-900 dark:text-gray-100 text-sm leading-tight">{prod.name || '—'}</div>
                          {prod.scientific_name && <div className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{prod.scientific_name}</div>}
                        </td>

                        {/* Barcode */}
                        <td className="hidden md:table-cell">
                          <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">{prod.barcode || '—'}</span>
                        </td>

                        {/* Quantity */}
                        <td className="text-center">
                          <span className={`text-sm font-bold ${stock.cls}`}>{item.stock_quantity}</span>
                        </td>

                        {/* Batch */}
                        <td className="hidden lg:table-cell text-center">
                          <span className="text-xs text-gray-500 dark:text-gray-400">{item.batch_number || '—'}</span>
                        </td>

                        {/* Expiry */}
                        <td className="hidden sm:table-cell text-center">
                          <div className="flex flex-col items-center gap-1">
                            {expiry.badge && (
                              <span className={`badge text-[10px] ${expiry.badge}`}>
                                {item.expiry_date && new Date(item.expiry_date).getTime() <= Date.now() ? 'منتهي' : Math.ceil((new Date(item.expiry_date).getTime() - Date.now()) / 86400000) <= 30 ? 'منتهي قريباً' : 'وشيك الانتهاء'}
                              </span>
                            )}
                            <span className={`text-xs ${expiry.cls}`}>{expiry.label}</span>
                          </div>
                        </td>

                        {/* Cost price */}
                        <td className="hidden md:table-cell text-center text-xs text-gray-500 dark:text-gray-400">
                          {item.cost_price?.toLocaleString() || '—'}
                        </td>

                        {/* Retail price */}
                        <td className="text-center text-xs font-semibold text-gray-800 dark:text-gray-200">
                          {item.retail_price?.toLocaleString() || '—'}
                        </td>

                        {/* Profit */}
                        <td className="hidden lg:table-cell text-center">
                          {profit !== null ? (
                            <span className={`text-xs font-bold ${profitPositive ? 'text-success-700 dark:text-success-400' : 'text-red-600 dark:text-red-400'}`}>
                              {profitPositive ? '+' : ''}{parseFloat(profit).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400 dark:text-gray-500">—</span>
                          )}
                        </td>

                        {/* Min stock */}
                        <td className="hidden md:table-cell text-center text-xs text-gray-500 dark:text-gray-400">
                          {item.minimum_stock_threshold}
                        </td>

                        {/* Status badge */}
                        <td className="text-center">
                          {clientStatus === 'expired'
                            ? <span className="badge badge-danger">منتهي</span>
                            : clientStatus === 'expiring'
                            ? <span className="badge badge-warning">قرب الانتهاء</span>
                            : <span className={`badge ${stock.badge}`}>{stock.text}</span>}
                        </td>

                        {/* Edit */}
                        <td className="text-center">
                          <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => startEdit(item)}
                            className="btn btn-sm bg-accent-100 dark:bg-accent-900/30 text-accent-700 dark:text-accent-300 hover:bg-accent-200 dark:hover:bg-accent-900/50"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                            تعديل
                          </button>
                          <button
                            onClick={() => openUnitsModal(item)}
                            className="btn btn-sm bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/50"
                            title="إدارة الوحدات"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                            وحدات
                          </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {visibleItems.map((item) => {
                const prod = item.product || {}
                const expiry = getExpiryMeta(item.expiry_date)
                const stock = getStockMeta(item.stock_quantity, item.minimum_stock_threshold)
                const profit = item.retail_price && item.cost_price
                  ? item.retail_price - item.cost_price
                  : null
                const clientStatus = getClientStatus(item)

                return (
                  <article key={item.id} className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="break-words text-sm font-bold text-gray-900 dark:text-gray-100">{prod.name || '—'}</h3>
                        {prod.scientific_name && <p className="mt-0.5 break-words text-xs text-gray-500 dark:text-gray-400">{prod.scientific_name}</p>}
                        <p className="mt-1 break-all font-mono text-[11px] text-gray-400 dark:text-gray-500">{prod.barcode || 'بدون باركود'}</p>
                      </div>
                      <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${stock.cls} bg-gray-50 dark:bg-gray-900/50`}>{item.stock_quantity} قطعة</span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-gray-100 pt-3 text-xs dark:border-gray-700">
                      <div><span className="text-gray-500 dark:text-gray-400">سعر البيع</span><p className="mt-0.5 font-semibold text-gray-800 dark:text-gray-200">{item.retail_price?.toLocaleString() || '—'}</p></div>
                      <div><span className="text-gray-500 dark:text-gray-400">سعر الشراء</span><p className="mt-0.5 font-semibold text-gray-800 dark:text-gray-200">{item.cost_price?.toLocaleString() || '—'}</p></div>
                      <div><span className="text-gray-500 dark:text-gray-400">الصلاحية</span><p className={`mt-0.5 ${expiry.cls}`}>{expiry.label}</p></div>
                      <div><span className="text-gray-500 dark:text-gray-400">التشغيلة</span><p className="mt-0.5 text-gray-800 dark:text-gray-200">{item.batch_number || '—'}</p></div>
                      <div><span className="text-gray-500 dark:text-gray-400">الحد الأدنى</span><p className="mt-0.5 text-gray-800 dark:text-gray-200">{item.minimum_stock_threshold ?? '—'}</p></div>
                      <div><span className="text-gray-500 dark:text-gray-400">الربح للوحدة</span><p className={`mt-0.5 font-semibold ${profit > 0 ? 'text-success-700 dark:text-success-400' : 'text-gray-800 dark:text-gray-200'}`}>{profit === null ? '—' : profit.toLocaleString()}</p></div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-3 dark:border-gray-700">
                      {clientStatus === 'expired'
                        ? <span className="badge badge-danger">منتهي</span>
                        : clientStatus === 'expiring'
                        ? <span className="badge badge-warning">قرب الانتهاء</span>
                        : <span className={`badge ${stock.badge}`}>{stock.text}</span>}
                      <div className="flex gap-2">
                        <button onClick={() => startEdit(item)} className="btn btn-sm bg-accent-100 text-accent-700 hover:bg-accent-200 dark:bg-accent-900/30 dark:text-accent-300 dark:hover:bg-accent-900/50">تعديل</button>
                        <button onClick={() => openUnitsModal(item)} className="btn btn-sm bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/50">الوحدات</button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Add Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setShowAddModal(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/80 dark:border-gray-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-accent-100 dark:bg-accent-900/30 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-accent-600 dark:text-accent-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
                </div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">إضافة منتج للمخزون</h3>
              </div>
              <button onClick={() => setShowAddModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">ابحث عن منتج</label>
                <input
                  value={productSearch}
                  onChange={(e) => { setProductSearch(e.target.value); setSelectedProduct(null) }}
                  placeholder="اسم المنتج أو الباركود..."
                  className="input"
                />
                {searchResults.length > 0 && !selectedProduct && (
                  <div className="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-xl mt-2 divide-y divide-gray-100 dark:divide-gray-700">
                    {searchResults.map((p) => (
                      <button key={p.id} onClick={() => selectProduct(p)}
                        className="w-full text-right px-4 py-2.5 hover:bg-accent-50 dark:hover:bg-accent-900/20 text-sm transition-colors">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{p.name}</span>
                        {p.scientific_name && <span className="text-gray-500 dark:text-gray-400 mr-2">{p.scientific_name}</span>}
                        {p.barcode && <span className="text-gray-400 dark:text-gray-500 mr-2">باركود: {p.barcode}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {selectedProduct && (
                <div className="flex items-center gap-2 p-3 bg-accent-50 dark:bg-accent-900/20 border border-accent-200 dark:border-accent-800 rounded-xl">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-accent-600 dark:text-accent-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                  <div>
                    <span className="font-bold text-sm text-accent-800 dark:text-accent-300">{selectedProduct.name}</span>
                    {selectedProduct.scientific_name && <span className="text-accent-600 dark:text-accent-400 mr-2 text-sm">({selectedProduct.scientific_name})</span>}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الكمية</label>
                  <input type="number" min="1" value={addForm.quantity} onChange={(e) => setAddForm({ ...addForm, quantity: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">رقم التشغيلة</label>
                  <input value={addForm.batch_number} onChange={(e) => setAddForm({ ...addForm, batch_number: e.target.value })} placeholder="اختياري" className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">تاريخ الانتهاء</label>
                  <input type="date" value={addForm.expiry_date} onChange={(e) => setAddForm({ ...addForm, expiry_date: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">سعر الشراء (د.ع)</label>
                  <input type="number" min="0" step="1" value={addForm.cost_price} onChange={(e) => setAddForm((prev) => ({ ...prev, cost_price: e.target.value, retail_price: retailPriceEdited ? prev.retail_price : (Number(e.target.value) > 0 ? (Number(e.target.value) * (1 + defaultProfitPercent / 100)).toFixed(0) : '') }))} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">سعر البيع (د.ع)</label>
                  <input type="number" min="0" step="1" value={addForm.retail_price} onChange={(e) => { setRetailPriceEdited(true); setAddForm({ ...addForm, retail_price: e.target.value }) }} className="input" />
                </div>
                <p className="col-span-2 text-xs text-gray-500 dark:text-gray-400">اقتراح تلقائي بزيادة {defaultProfitPercent}% على سعر الشراء. تقدر تعدّل سعر البيع قبل الإضافة.</p>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الحد الأدنى</label>
                  <input type="number" min="0" value={addForm.minimum_stock_threshold} onChange={(e) => setAddForm({ ...addForm, minimum_stock_threshold: e.target.value })} className="input" />
                </div>
              </div>
            </div>

            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setShowAddModal(false)} className="btn btn-outline btn-md flex-1">إلغاء</button>
              <button onClick={addToInventory} disabled={adding || !selectedProduct} className="btn btn-primary btn-md flex-1">
                {adding ? 'جاري...' : 'إضافة للمخزون'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/80 dark:border-gray-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-accent-100 dark:bg-accent-900/30 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-accent-600 dark:text-accent-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                </div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">تعديل المنتج</h3>
              </div>
              <button onClick={() => setEditing(null)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">سعر البيع</label>
                  <input type="number" step="0.01" value={editForm.retail_price} onChange={(e) => setEditForm({ ...editForm, retail_price: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">سعر التكلفة</label>
                  <input type="number" step="0.01" value={editForm.cost_price} onChange={(e) => setEditForm({ ...editForm, cost_price: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الكمية</label>
                  <input type="number" min="0" value={editForm.stock_quantity} onChange={(e) => setEditForm({ ...editForm, stock_quantity: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الحد الأدنى</label>
                  <input type="number" min="0" value={editForm.minimum_stock_threshold} onChange={(e) => setEditForm({ ...editForm, minimum_stock_threshold: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الباركود</label>
                  <input value={editForm.barcode} onChange={(e) => setEditForm({ ...editForm, barcode: e.target.value })} placeholder="اختياري" className="input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">رقم التشغيلة</label>
                  <input value={editForm.batch_number} onChange={(e) => setEditForm({ ...editForm, batch_number: e.target.value })} placeholder="اختياري" className="input" />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">تاريخ الانتهاء</label>
                  <input type="date" value={editForm.expiry_date} onChange={(e) => setEditForm({ ...editForm, expiry_date: e.target.value })} className="input" />
                </div>
              </div>
            </div>

            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setEditing(null)} className="btn btn-outline btn-md flex-1">إلغاء</button>
              <button onClick={() => saveEdit(editing)} className="btn btn-primary btn-md flex-1">حفظ التعديلات</button>
            </div>
          </div>
        </div>
      )}

      {/* Image Upload Modal */}
      {showImageModal && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setShowImageModal(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/80 dark:border-gray-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-accent-100 dark:bg-accent-900/30 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-accent-600 dark:text-accent-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">إضافة منتجات بصورة</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">صور قائمة الأدوية أو الفاتورة واستخرج المنتجات</p>
                </div>
              </div>
              <button onClick={() => setShowImageModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5">
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageSelect} hidden />
              {!imagePreview ? (
                <button onClick={() => fileInputRef.current?.click()} className="w-full h-40 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-2xl flex items-center justify-center text-gray-400 hover:border-accent-400 hover:text-accent-500 dark:hover:border-accent-500 dark:hover:text-accent-400 transition-colors">
                  <div className="text-center">
                    <div className="w-12 h-12 rounded-2xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center mx-auto mb-3">
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    </div>
                    <div className="font-semibold text-sm">اضغط لاختيار صورة</div>
                    <div className="text-xs text-gray-400 mt-1">PNG, JPG, WEBP</div>
                  </div>
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <img src={imagePreview} alt="Preview" className="max-h-48 mx-auto rounded-xl border border-gray-200 dark:border-gray-600" />
                    <button onClick={() => { setImageFile(null); setImagePreview(null); setOcrResults(null) }}
                      className="absolute top-2 left-2 w-7 h-7 rounded-lg bg-red-500 text-white flex items-center justify-center hover:bg-red-600 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                  </div>
                </div>
              )}

              {ocrResults && ocrResults.matched_count > 0 && (
                <div className="p-3 bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 rounded-xl mt-4">
                  <p className="font-bold text-success-700 dark:text-success-300 text-sm">{ocrResults.message}</p>
                  <p className="text-xs text-success-600 dark:text-success-400 mt-1">تم التعرف على {ocrResults.matched_count} منتج</p>
                  {ocrResults.added?.length > 0 && (
                    <ul className="text-xs text-gray-700 dark:text-gray-300 mt-2 space-y-1">
                      {ocrResults.added.map((a, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-success-500"></span>
                          {a.product} — {a.action === 'created' ? 'إضافة جديدة' : 'زيادة الكمية'}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {ocrResults && ocrResults.matched_count === 0 && (
                <div className="space-y-3 mt-4">
                  <div className="p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-xl">
                    <p className="font-bold text-amber-700 dark:text-amber-300 text-sm">⚠ {ocrResults.message}</p>
                    {ocrResults.extracted_text && <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">النص المستخرج: {ocrResults.extracted_text}</p>}
                  </div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">ابحث عن منتج لإضافته يدوياً:</label>
                  <input value={productSearch} onChange={(e) => { setProductSearch(e.target.value); setSelectedProduct(null) }} placeholder="اسم المنتج..." className="input" />
                  {searchResults.length > 0 && !selectedProduct && (
                    <div className="max-h-32 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-xl divide-y divide-gray-100 dark:divide-gray-700">
                      {searchResults.map((p) => (
                        <button key={p.id} onClick={() => selectProduct(p)}
                          className="w-full text-right px-4 py-2 hover:bg-accent-50 dark:hover:bg-accent-900/20 text-sm transition-colors">
                          <span className="font-semibold text-gray-900 dark:text-gray-100">{p.name}</span>
                          {p.scientific_name && <span className="text-gray-500 dark:text-gray-400 mr-2">{p.scientific_name}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {selectedProduct && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">الكمية</label>
                        <input type="number" min="1" value={addForm.quantity} onChange={(e) => setAddForm({ ...addForm, quantity: e.target.value })} className="input text-sm" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">سعر البيع</label>
                        <input type="number" step="0.01" value={addForm.retail_price} onChange={(e) => setAddForm({ ...addForm, retail_price: e.target.value })} className="input text-sm" />
                      </div>
                      <button onClick={async () => { setAdding(true); try { await api.post('/pharmacy/inventory/add', { product_id: selectedProduct.id, quantity: parseInt(addForm.quantity) || 1, retail_price: parseFloat(addForm.retail_price) || 0 }); setMessage('✅ تمت الإضافة.'); fetchItems(); fetchStats(); setSelectedProduct(null); setProductSearch(''); } catch { setMessage('❌ فشل.'); } finally { setAdding(false) } }}
                        disabled={adding}
                        className="col-span-2 btn btn-primary btn-md">{adding ? 'جاري...' : 'إضافة للمخزون'}</button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => { setShowImageModal(false); setImageFile(null); setImagePreview(null); setOcrResults(null); setSelectedProduct(null); setProductSearch('') }}
                className="btn btn-outline btn-md flex-1">إغلاق</button>
              {imageFile && !ocrResults && (
                <button onClick={processImage} disabled={imageProcessing}
                  className="btn btn-primary btn-md flex-1">
                  {imageProcessing ? 'جاري المعالجة...' : 'استخراج المنتجات'}
                </button>
              )}
              {ocrResults && ocrResults.matched_count > 0 && (
                <button onClick={() => { setShowImageModal(false); setImageFile(null); setImagePreview(null); setOcrResults(null) }}
                  className="btn btn-success btn-md flex-1">تم</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Units Modal */}
      {unitModalFor && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setUnitModalFor(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg border border-gray-200/80 dark:border-gray-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">وحدات البيع</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{unitModalFor.product?.name || ''}</p>
                </div>
              </div>
              <button onClick={() => setUnitModalFor(null)} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5 space-y-4">
              {unitsLoading ? (
                <div className="flex justify-center py-8">
                  <div className="w-8 h-8 border-4 border-amber-200 dark:border-amber-800 border-t-amber-600 dark:border-t-amber-400 rounded-full animate-spin"></div>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {units.length === 0 && (
                      <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">لا توجد وحدات. أضف الوحدة الأساسية (قطعة) ثم البدائل.</p>
                    )}
                    {units.map((u) => (
                      <div key={u.id} className="flex items-center gap-2 p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700">
                        <div className="flex-1 min-w-0">
                          <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">{u.name}</span>
                          {u.is_default && <span className="badge badge-success mr-2 text-[10px]">افتراضية</span>}
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">{u.multiplier} = قطعة</div>
                        </div>
                        <button onClick={() => { setEditingUnitId(u.id); setUnitForm({ name: u.name, multiplier: u.multiplier, is_default: !!u.is_default }) }} className="text-accent-600 dark:text-accent-400 hover:underline text-xs font-semibold">تعديل</button>
                        <button onClick={() => deleteUnit(u)} className="text-red-500 hover:underline text-xs font-semibold">حذف</button>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-gray-100 dark:border-gray-700 pt-4">
                    <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">{editingUnitId ? 'تعديل الوحدة' : 'إضافة وحدة'}</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">اسم الوحدة</label>
                        <input value={unitForm.name} onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })} placeholder="مثال: علبة، شريط" className="input" />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الكمية (قطع)</label>
                        <input type="number" min="0.0001" step="0.0001" value={unitForm.multiplier} onChange={(e) => setUnitForm({ ...unitForm, multiplier: e.target.value })} placeholder="مثال: 24" className="input" />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 mt-3 text-sm text-gray-700 dark:text-gray-300">
                      <input type="checkbox" checked={unitForm.is_default} onChange={(e) => setUnitForm({ ...unitForm, is_default: e.target.checked })} className="w-4 h-4" />
                      الوحدة الافتراضية (القطعة)
                    </label>
                    <button onClick={saveUnit} disabled={!unitForm.name.trim() || !unitForm.multiplier} className="mt-4 w-full btn btn-amber btn-md">
                      {editingUnitId ? 'حفظ التعديل' : 'إضافة الوحدة'}
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setUnitModalFor(null)} className="btn btn-outline btn-md flex-1">إغلاق</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
