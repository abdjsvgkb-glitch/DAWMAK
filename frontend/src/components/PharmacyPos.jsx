import { useState, useEffect, useRef } from 'react'
import Quagga from 'quagga'
import api from '../axios.js'
import { useBarcodeScanner } from '../hooks/useBarcodeScanner'

export default function PharmacyPos({ user, usdRate, setUsdRate }) {
  const [items, setItems] = useState([])
  const [cart, setCart] = useState([])
  const [search, setSearch] = useState('')
  const [clients, setClients] = useState([])
  const [selectedClient, setSelectedClient] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [amountPaid, setAmountPaid] = useState('')
  const [discountPercent, setDiscountPercent] = useState(0)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [lowStockAlerts, setLowStockAlerts] = useState([])
  const [loadingInventory, setLoadingInventory] = useState(true)
  const [imageProcessing, setImageProcessing] = useState(false)
  const [extractedItems, setExtractedItems] = useState([])
  const [manualBarcode, setManualBarcode] = useState('')
  const [showCameraScanner, setShowCameraScanner] = useState(false)
  const [barcodeDetected, setBarcodeDetected] = useState('')
  const fileInputRef = useRef(null)
  const searchInputRef = useRef(null)
  const manualBarcodeInputRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable
      if (e.key === 'F2') { e.preventDefault(); searchInputRef.current?.focus() }
      else if (e.key === 'F3') { e.preventDefault(); manualBarcodeInputRef.current?.focus() }
      else if (e.key === 'F4') { e.preventDefault(); setShowCameraScanner(true) }
      else if (e.key === 'Escape' && !showCameraScanner) { setCart([]) }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && cart.length > 0 && !typing) { submitOrder() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, showCameraScanner])

  // The hardware/keyboard-wedge scanner now hits the correct pharmacy-inventory
  // endpoint directly and hands us back the resolved batch/item, not a raw
  // barcode string - fixes the "[object Object]" 404 bug.
  const { scanning } = useBarcodeScanner(
    (data) => { if (data) addToCart(data); else setMessage('المنتج غير موجود في المخزون.') },
    { endpoint: '/pharmacy/pos/barcode/{barcode}', enabled: !showCameraScanner }
  )

  useEffect(() => { fetchItems(); fetchClients() }, [])

  const fetchItems = async () => {
    setLoadingInventory(true)
    try {
      const res = await api.get('/pharmacy/pos/inventory')
      setItems(Array.isArray(res.data) ? res.data : [])
    } catch { setItems([]) }
    finally { setLoadingInventory(false) }
  }

  const fetchClients = async () => {
    try {
      const res = await api.get('/clients')
      setClients(Array.isArray(res.data) ? res.data : [])
    } catch { setClients([]) }
  }

  const handleSearch = async (e) => {
    e?.preventDefault()
    if (!search.trim()) { fetchItems(); return }
    try {
      const res = await api.get('/pharmacy/pos/search', { params: { q: search } })
      const results = Array.isArray(res.data) ? res.data : []
      setItems(results.length > 0 ? groupItems(results) : [])
    } catch { setItems([]) }
  }

  const searchByBarcode = async (barcode) => {
    if (!barcode) return
    try {
      const res = await api.get(`/pharmacy/pos/barcode/${barcode}`)
      if (res.data) addToCart(res.data)
      else setMessage('المنتج غير موجود في المخزون.')
    } catch { setMessage('المنتج غير موجود في المخزون.') }
  }

  const startCameraScan = () => {
    setBarcodeDetected('')
    setMessage('جاري تشغيل الكاميرا...')
    const container = document.getElementById('pharmacy-barcode-reader')
    if (container) container.innerHTML = ''
    try { Quagga.offDetected(); Quagga.stop() } catch {}
    Quagga.init({
      inputStream: { type: 'LiveStream', constraints: { facingMode: 'environment', width: 640, height: 480 }, target: container },
      decoder: { readers: ['ean_reader', 'ean_8_reader', 'code_128_reader', 'code_39_reader', 'upc_reader', 'upc_e_reader'] },
    }, (err) => {
      if (err) { console.error('Quagga init error:', err); setMessage('تعذر الوصول إلى الكاميرا.'); return }
      setMessage('')
      Quagga.start()
      Quagga.onDetected(async (result) => {
        const code = result.codeResult.code
        if (!code) return
        setBarcodeDetected(code)
        setMessage(`تم التعرف: ${code} - جاري البحث...`)
        Quagga.stop()
        await searchByBarcode(code)
        setShowCameraScanner(false)
      })
    })
  }

  const stopCameraScan = () => {
    try { Quagga.offDetected(); Quagga.stop() } catch {}
  }

  useEffect(() => {
    if (showCameraScanner) {
      // Auto-start scanning as soon as the modal is visible, don't make the
      // user hunt for a "restart scan" button first.
      const t = setTimeout(startCameraScan, 150)
      return () => { clearTimeout(t); stopCameraScan() }
    }
    return undefined
  }, [showCameraScanner])

  const groupItems = (flat) => {
    const map = {}
    flat.forEach((item) => {
      const pid = item.product_id
      if (!map[pid]) {
        map[pid] = {
          product_id: pid,
          product: item.product,
          bonus: item.bonus || null,
          units: item.units || [],
          total_quantity: 0,
          batches: [],
        }
      }
      map[pid].total_quantity += item.stock_quantity
      map[pid].batches.push({
        id: item.id,
        batch_number: item.batch_number,
        expiry_date: item.expiry_date,
        stock_quantity: item.stock_quantity,
        retail_price: item.retail_price,
        cost_price: item.cost_price,
        discount_percent: item.discount_percent,
        minimum_stock_threshold: item.minimum_stock_threshold,
        units: item.units || [],
        bonus: item.bonus || null,
      })
    })
    return Object.values(map)
  }

  const getPrice = (batch) => {
    const retail = parseFloat(batch.retail_price) || 0
    const cost = parseFloat(batch.cost_price) || 0
    return retail > 0 ? retail : (cost > 0 ? cost * 1.1 : 0)
  }

  const addToCart = (batch) => {
    const batchId = batch.id || batch.inventory_id
    const price = getPrice(batch)
    const units = Array.isArray(batch.units) && batch.units.length > 0 ? batch.units : null
    const defaultUnit = units?.find((u) => u.is_default) || units?.[0] || null

    setCart((prev) => {
      const existing = prev.find((c) => c.batch_id === batchId)
      if (existing) {
        return prev.map((c) => c.batch_id === batchId ? { ...c, qty: c.qty + 1 } : c)
      }
      return [...prev, {
        batch_id: batchId,
        product_id: batch.product_id,
        product_name: batch.product?.name || batch.name || 'منتج',
        qty: 1,
        price,
        bonus: batch.bonus || null,
        batch_number: batch.batch_number,
        expiry_date: batch.expiry_date,
        units,
        unit: defaultUnit,
      }]
    })
  }

  // Returns the conversion factor (base pieces per 1 of the selected unit).
  const unitFactor = (c) => (c.unit && c.unit.multiplier ? parseFloat(c.unit.multiplier) : 1)

  // Per-unit unit price = base price × multiplier.
  const unitPrice = (c) => c.price * unitFactor(c)

  // Base pieces that must be decremented from stock for a cart line.
  const baseQty = (c) => (c.qty || 0) * unitFactor(c)

  const bonusCountFor = (c) => {
    if (!c?.bonus || !c.bonus.buy || c.bonus.buy <= 0) return 0
    return Math.floor(baseQty(c) / c.bonus.buy) * c.bonus.get
  }

  const updateCartQty = (batchId, qty) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.batch_id !== batchId))
      return
    }
    setCart((prev) => prev.map((c) => c.batch_id === batchId ? { ...c, qty } : c))
  }

  const subtotal = cart.reduce((s, c) => s + unitPrice(c) * c.qty, 0)
  const cartQtySum = cart.reduce((s, c) => s + c.qty, 0)
  const cartBonusTotal = cart.reduce((s, c) => s + bonusCountFor(c), 0)
  const discountVal = subtotal * (discountPercent / 100)
  const total = subtotal - discountVal
  const safeUsdRate = usdRate || 1500
  const totalIQD = total * safeUsdRate
  const paidNum = parseFloat(amountPaid) || 0
  const dueAmount = Math.max(0, total - paidNum)
  const changeDue = Math.max(0, paidNum - total)

  const submitOrder = async () => {
    if (cart.length === 0) return setMessage('أضف منتجات للسلة أولاً.')
    if (paymentMethod !== 'cash' && !selectedClient) return setMessage('اختر عميل للدفع بالآجل أو الجزئي.')
    if (paymentMethod === 'cash' && paidNum <= 0) return setMessage('أدخل المبلغ المدفوع.')

    setLoading(true); setMessage('')
    try {
      const res = await api.post('/pharmacy/pos/checkout', {
        client_id: selectedClient || null,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        items: cart.map((c) => ({ pharmacy_inventory_id: c.batch_id, quantity: baseQty(c) })),
        discount_percent: parseFloat(discountPercent || 0),
        payment_method: paymentMethod,
        amount_paid: paidNum,
      })

      const { order, low_stock_alerts } = res.data
      if (low_stock_alerts?.length > 0) setLowStockAlerts(low_stock_alerts)

      setCart([])
      setSelectedClient('')
      setCustomerName('')
      setCustomerPhone('')
      setAmountPaid('')
      setDiscountPercent(0)
      setMessage('✅ تمت عملية البيع بنجاح.')
      printReceipt(order)
      fetchItems()
    } catch (err) {
      setMessage(err.response?.data?.message || '❌ فشلت عملية البيع.')
    } finally { setLoading(false) }
  }

  const printReceipt = (order) => {
    const formatPrice = (n) => (parseFloat(n || 0).toFixed(2))
    const itemsHtml = (order.order_items || order.orderItems || []).map((i) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #ddd;text-align:right">${i.product?.name || 'منتج'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #ddd;text-align:center">${i.quantity}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #ddd;text-align:left">${formatPrice(i.price)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #ddd;text-align:left">${formatPrice(i.price * i.quantity)}</td>
      </tr>
    `).join('')

    const content = `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>فاتورة #${order.id}</title>
    <style>
      * { margin:0; padding:0; box-sizing:border-box; }
      body { font-family:'Segoe UI',Tahoma,sans-serif; padding:30px; direction:rtl; color:#333; }
      .invoice { max-width:750px; margin:0 auto; background:#fff; border-radius:12px; box-shadow:0 4px 20px rgba(0,0,0,0.08); overflow:hidden; }
      .header { background:linear-gradient(135deg,#fbbf24,#f59e0b); padding:24px; text-align:center; color:#78350f; }
      .header h1 { font-size:28px; font-weight:900; }
      .header p { font-size:14px; opacity:0.9; }
      .info { padding:20px 24px; background:#fffbeb; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; }
      .info div { font-size:14px; }
      .info strong { color:#78350f; }
      table { width:100%; border-collapse:collapse; margin:16px 0; }
      th { background:#1f2937; color:#fff; padding:12px; font-size:14px; text-align:center; }
      td { padding:10px 12px; border-bottom:1px solid #eee; font-size:14px; }
      .totals { padding:20px 24px; background:#f9fafb; border-top:2px solid #e5e7eb; }
      .totals .row { display:flex; justify-content:space-between; padding:6px 0; font-size:15px; }
      .totals .final { background:linear-gradient(135deg,#16a34a,#15803d); color:#fff; padding:14px 20px; border-radius:10px; font-size:18px; font-weight:800; margin-top:12px; }
      .footer { text-align:center; padding:16px; color:#999; font-size:12px; }
    </style></head><body>
    <div class="invoice">
      <div class="header">
        <h1>🧾 فاتورة بيع #${order.id}</h1>
        <p>${user.store_name || 'صيدلية'} — ${new Date().toLocaleDateString('ar-IQ')}</p>
      </div>
      <div class="info">
        <div><strong>العميل:</strong> ${order.customer_name || order.client?.name || 'نقدي'}</div>
        <div><strong>نوع الدفع:</strong> ${order.payment_method === 'cash' ? 'نقدي' : order.payment_method === 'credit' ? 'آجل' : 'جزئي'}</div>
      </div>
      <table><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر القطعة</th><th>الإجمالي</th></tr></thead><tbody>${itemsHtml}</tbody></table>
      <div class="totals">
        <div class="row"><span>المجموع</span><span>${formatPrice(order.total_amount)} $</span></div>
        ${order.discount_percent > 0 ? `<div class="row"><span>الخصم (${order.discount_percent}%)</span><span>-${formatPrice(order.total_amount * order.discount_percent / 100)} $</span></div>` : ''}
        <div class="row"><span>المدفوع</span><span>${formatPrice(order.amount_paid)} $</span></div>
        ${order.due_amount > 0 ? `<div class="row"><span>المتبقي</span><span>${formatPrice(order.due_amount)} $</span></div>` : ''}
        ${order.change_due > 0 ? `<div class="row"><span>الباقي</span><span>${formatPrice(order.change_due)} $</span></div>` : ''}
        <div class="final"><span>الإجمالي</span><span>${formatPrice(order.total_amount)} $ / ${(order.total_amount * safeUsdRate).toLocaleString()} د.ع</span></div>
      </div>
      <div class="footer">شكراً لتسوقكم معنا</div>
    </div></body></html>`

    const win = window.open('', '_blank')
    if (win) { win.document.write(content); win.document.close(); win.print() }
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImageProcessing(true); setMessage('')
    try {
      const form = new FormData()
      form.append('image', file)
      const res = await api.post('/image-order/upload', form)
      const matched = res.data?.products || res.data?.matched_products || []
      if (matched.length > 0) {
        setExtractedItems(matched)
        setSearch(matched.map((m) => m.name).join(', '))
        setImageProcessing(false)
        handleSearch()
      } else {
        setMessage('لم يتم التعرف على منتجات من الصورة.')
      }
    } catch { setMessage('فشل معالجة الصورة.') }
    finally { setImageProcessing(false) }
  }

  const messageTone = message.includes('✅') ? 'success' : message.includes('❌') ? 'error' : 'info'

  return (
    <div className="flex flex-col lg:flex-row gap-5 h-full">
      {/* Products */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top action bar */}
        <div className="card card-pad mb-4">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
            <div>
              <h1 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white">نقطة البيع</h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">مسح، بيع، إتمام — بدون تعقيد</p>
            </div>
            <span className="badge badge-success">متصلة بنظام المخزون</span>
          </div>

          {/* Search (primary scan entry) */}
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input ref={searchInputRef} value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم أو الباركود... (F2)" className="input pr-10" />
            </div>
            <button type="submit" className="btn-primary btn-md">بحث</button>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} hidden />
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={imageProcessing} title="رفع صورة لاستخراج منتجات" className="btn-outline btn-md">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9zM15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              {imageProcessing ? 'جارٍ المعالجة...' : 'صورة'}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            <div className="flex gap-2">
              <input ref={manualBarcodeInputRef} value={manualBarcode} onChange={(e) => setManualBarcode(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && manualBarcode.trim()) { searchByBarcode(manualBarcode.trim()); setManualBarcode('') } }}
                placeholder="الباركود يدوياً... (F3)" className="input" dir="ltr" />
              <button type="button" onClick={() => { if (manualBarcode.trim()) { searchByBarcode(manualBarcode.trim()); setManualBarcode('') } }}
                className="btn-outline btn-md shrink-0">مسح</button>
            </div>
            <button type="button" onClick={() => setShowCameraScanner(true)} title="مسح بالكاميرا (F4)" className="btn-success btn-md">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9zM15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              مسح بالكاميرا
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs text-gray-400 dark:text-gray-500">
            <span className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${scanning ? 'bg-success-500 animate-pulse' : 'bg-gray-300 dark:bg-gray-600'}`} />
              {scanning ? 'الماسح يعمل... جارٍ البحث' : 'الماسح الضوئي (USB) تلقائي'}
            </span>
            <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
            <span className="hidden sm:inline">اختصارات: F2 بحث، F3 باركود، F4 كاميرا، Esc مسح السلة</span>
          </div>
        </div>

        {message && (
          <div className={`mb-4 px-4 py-3 rounded-xl border text-sm font-semibold ${
            messageTone === 'success' ? 'bg-success-50 border-success-200 text-success-800 dark:bg-success-900/30 dark:text-success-300' :
            messageTone === 'error' ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/30 dark:text-red-300' :
            'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'}`}>
            {message}
          </div>
        )}

        {lowStockAlerts.length > 0 && (
          <div className="card card-pad mb-4 border-red-200 dark:border-red-800">
            <h4 className="font-bold text-red-700 dark:text-red-300 mb-2 flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
              منتجات بحاجة لإعادة طلب
            </h4>
            {lowStockAlerts.map((a, i) => (
              <div key={i} className="text-sm text-red-600 dark:text-red-300 mb-1"><strong>{a.product_name}</strong>: المخزون {a.current_stock} (الحد: {a.threshold})</div>
            ))}
            <button onClick={() => setLowStockAlerts([])} className="mt-2 btn-outline btn-sm">حسناً</button>
          </div>
        )}

        {/* Products grid */}
        <div className="card card-pad flex-1 min-h-0 flex flex-col">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 overflow-y-auto pr-1" style={{ maxHeight: '62vh' }}>
            {loadingInventory && Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="h-24 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
            ))}
            {!loadingInventory && items.map((group) => (
              <div key={group.product_id} className="mb-2">
                <div className="font-bold text-xs mb-1.5 text-gray-700 dark:text-gray-300 truncate">{group.product?.name || 'منتج'}</div>
                {group.batches?.map((batch) => {
                  const out = batch.stock_quantity <= 0
                  const low = !out && batch.stock_quantity <= (batch.minimum_stock_threshold || 0)
                  return (
                    <button key={batch.id} onClick={() => addToCart(batch)} disabled={out}
                      className={`w-full p-2.5 mb-1.5 border rounded-xl text-right transition-all ${out
                        ? 'bg-gray-50 dark:bg-gray-800 opacity-50 cursor-not-allowed'
                        : 'bg-white dark:bg-gray-700 border-gray-200 dark:border-gray-600 hover:border-accent-400 hover:shadow-md hover:-translate-y-px'}`}
                    >
                      <div className={`flex items-center justify-between gap-1 ${out ? 'text-gray-400' : 'text-accent-700 dark:text-accent-300'}`}>
                        <span className="font-bold text-sm whitespace-nowrap">{getPrice(batch) > 0 ? getPrice(batch).toFixed(2) + ' $' : 'بلا سعر'}</span>
                        {!out && <span className="text-accent-400 dark:text-accent-500">＋</span>}
                      </div>
                      <div className="text-[11px] mt-1 flex items-center gap-1">
                        <span className={`font-bold ${out ? 'text-gray-400' : low ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'}`}>
                          متبقي {batch.stock_quantity}
                        </span>
                        {batch.expiry_date && (
                          <span className={`text-[9px] ${out ? 'text-gray-400' : low ? 'text-amber-500' : 'text-gray-400'}`}>· {batch.expiry_date}</span>
                        )}
                      </div>
                      {!out && batch.bonus && batch.bonus.buy > 0 && (
                        <div className="mt-1.5 text-[10px] font-bold text-success-700 dark:text-success-300 bg-success-50 dark:bg-success-900/40 border border-success-200 dark:border-success-800 rounded-md px-1.5 py-0.5 text-center">
                          اشترِ {batch.bonus.buy} خذ {batch.bonus.get}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
            {!loadingInventory && items.length === 0 && (
              <div className="col-span-full py-14 text-center">
                <p className="text-gray-400 dark:text-gray-500 font-semibold text-sm mb-2">لا توجد منتجات في المخزون المتاح</p>
                <p className="text-xs text-gray-400">جرّب تغيير كلمة البحث أو أضف منتجات من صفحة المخزون</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fixed Cart */}
      <div className="w-full lg:w-[380px] xl:w-[420px] shrink-0 flex flex-col lg:sticky lg:top-20 self-start">
        <div className="card card-pad flex flex-col h-full">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
              <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
              الفاتورة الحالية
            </h3>
            <div className="flex items-center gap-2">
              <span className="badge badge-neutral">{cartQtySum} قطعة</span>
              {cart.length > 0 && (
                <button onClick={() => setCart([])} className="text-gray-300 hover:text-red-500 transition-colors" title="مسح السلة (Esc)">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 space-y-2 max-h-[34vh] lg:max-h-[30vh] overflow-y-auto mb-4">
            {cart.map((c) => (
              <div key={c.batch_id} className="flex items-center gap-2 p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">{c.product_name}</div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">{unitPrice(c).toFixed(2)} $ × {c.qty} <span className="text-gray-400">= {(unitPrice(c) * c.qty).toFixed(2)}$</span></div>
                  {c.units && c.units.length > 0 && (
                    <div className="mt-1 flex items-center gap-1">
                      <select
                        value={c.unit ? c.unit.id : (c.units[0] ? c.units[0].id : '')}
                        onChange={(e) => {
                          const sel = c.units.find((u) => String(u.id) === String(e.target.value))
                          setCart((prev) => prev.map((x) => x.batch_id === c.batch_id ? { ...x, unit: sel } : x))
                        }}
                        className="text-[11px] px-1.5 py-0.5 border border-gray-200 dark:border-gray-600 rounded-md dark:bg-gray-800 text-gray-700 dark:text-gray-300"
                      >
                        {c.units.map((u) => (
                          <option key={u.id} value={u.id}>{u.name}{u.multiplier && u.multiplier !== 1 ? ` (${u.multiplier})` : ''}</option>
                        ))}
                      </select>
                      <span className="text-[10px] text-gray-400">= {baseQty(c)} قطعة</span>
                    </div>
                  )}
                  {bonusCountFor(c) > 0 && (
                    <div className="text-[10px] font-bold text-success-700 dark:text-success-300 mt-0.5">+ {bonusCountFor(c)} هدية (اشترِ {c.bonus.buy} خذ {c.bonus.get})</div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => updateCartQty(c.batch_id, c.qty - 1)} className="w-7 h-7 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 rounded-lg font-bold hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors">−</button>
                  <span className="font-bold w-7 text-center text-gray-900 dark:text-white text-sm">{c.qty}</span>
                  <button onClick={() => updateCartQty(c.batch_id, c.qty + 1)} className="w-7 h-7 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 rounded-lg font-bold hover:bg-success-50 hover:text-success-600 hover:border-success-200 transition-colors">+</button>
                </div>
                <button onClick={() => updateCartQty(c.batch_id, 0)} className="text-gray-300 hover:text-red-500 transition-colors shrink-0" aria-label="حذف">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                </button>
              </div>
            ))}
            {cart.length === 0 && (
              <div className="text-center py-12">
                <svg className="w-12 h-12 mx-auto text-gray-200 dark:text-gray-700 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4" /></svg>
                <p className="text-gray-400 dark:text-gray-500 text-sm font-semibold">السلة فارغة</p>
                <p className="text-xs text-gray-400 mt-1">اختر منتجات أو امسح باركود</p>
              </div>
            )}
          </div>

          {/* Totals */}
          <div className="border-t border-gray-100 dark:border-gray-700 pt-3 space-y-1.5 text-sm">
            <div className="flex justify-between text-gray-500 dark:text-gray-400"><span>المجموع</span><span>{subtotal.toFixed(2)}$</span></div>
            {cartBonusTotal > 0 && (
              <div className="flex justify-between font-bold text-success-700 dark:text-success-300"><span>هدايا (مجاناً)</span><span>+ {cartBonusTotal} قطعة</span></div>
            )}
            <div className="flex justify-between items-center text-gray-500 dark:text-gray-400">
              <span>الخصم (%)</span>
              <input type="number" value={discountPercent} onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, e.target.value)))}
                className="w-20 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-lg text-center text-sm dark:bg-gray-800" />
            </div>
            <div className="flex justify-between items-baseline pt-1">
              <span className="font-bold text-gray-900 dark:text-white">الإجمالي</span>
              <span className="text-2xl font-black text-accent-700 dark:text-accent-300">{total.toFixed(2)}$</span>
            </div>
            <div className="flex justify-between text-xs text-gray-400"><span>بالدينار العراقي</span><span>{totalIQD.toLocaleString()} د.ع</span></div>
          </div>

          {/* Payment */}
          <div className="border-t border-gray-100 dark:border-gray-700 pt-3 mt-3 space-y-2.5">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-gray-400 block mb-1.5">طريقة الدفع</span>
              <div className="grid grid-cols-3 gap-2">
                {[['cash', 'نقدي', 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1'], ['credit', 'آجل', 'M3 10h18M7 14h1m4 0h1m-7 3h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'], ['partial', 'جزئي', 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 3a4 4 0 10-8 0 4 4 0 008 0z']].map(([val, label, ic]) => (
                  <button key={val} type="button" onClick={() => setPaymentMethod(val)}
                    className={`py-2.5 rounded-xl border text-sm font-bold transition-all ${paymentMethod === val ? 'bg-accent-600 border-accent-600 text-white shadow-sm' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-accent-300'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod !== 'credit' && (
              <input type="number" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)}
                placeholder={`المبلغ المدفوع ($) ${paymentMethod === 'partial' ? '— سيُحسب المتبقي تلقائياً' : ''}`} className="input" />
            )}

            {/* Customer fields: only for Credit / Partial */}
            {(paymentMethod === 'credit' || paymentMethod === 'partial') && (
              <div className="space-y-2 pt-1">
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 block">بيانات العميل</span>
                <select value={selectedClient} onChange={(e) => setSelectedClient(e.target.value)} className="select">
                  <option value="">اختر العميل</option>
                  {clients.map((cl) => <option key={cl.id} value={cl.id}>{cl.name} {cl.phone ? `(${cl.phone})` : ''}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="اسم العميل" className="input" />
                  <input type="text" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="رقم الهاتف" className="input" />
                </div>
              </div>
            )}

            {dueAmount > 0 && <div className="badge badge-danger w-full justify-center py-2">المتبقي: {dueAmount.toFixed(2)}$ / {(dueAmount * safeUsdRate).toLocaleString()} د.ع</div>}
            {changeDue > 0 && <div className="badge badge-success w-full justify-center py-2">الباقي: {changeDue.toFixed(2)}$ / {(changeDue * safeUsdRate).toLocaleString()} د.ع</div>}

            <button onClick={submitOrder} disabled={loading || cart.length === 0}
              className="w-full btn-success btn-lg !py-4 text-base shadow-elevated">
              {loading ? 'جارٍ إتمام البيع...' : `إتمام البيع — ${total.toFixed(2)}$`}
            </button>
          </div>
        </div>
      </div>

      {showCameraScanner && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => { stopCameraScan(); setShowCameraScanner(false) }}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">مسح الباركود بالكاميرا</h3>
              <button onClick={() => { stopCameraScan(); setShowCameraScanner(false) }} className="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div id="pharmacy-barcode-reader" className="w-full rounded-xl bg-gray-900 overflow-hidden" style={{ minHeight: '280px', position: 'relative' }} />
              {barcodeDetected && <div className="bg-success-50 dark:bg-success-900/30 text-success-700 dark:text-success-300 p-3 rounded-xl text-center font-bold" dir="ltr">{barcodeDetected}</div>}
              <button onClick={startCameraScan} className="w-full btn-outline btn-md">إعادة المسح</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
