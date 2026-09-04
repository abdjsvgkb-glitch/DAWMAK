import { useEffect, useState, useRef } from 'react'
import api from '../axios.js'
import { useBarcodeScanner } from '../hooks/useBarcodeScanner'
import Quagga from 'quagga'

function PosSystem({ user, usdRate, setUsdRate }) {
  const [cartItems, setCartItems] = useState([])
  const [searchTerm, setSearchTerm] = useState('')
  const [products, setProducts] = useState([])
  const [clients, setClients] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [selectedClient, setSelectedClient] = useState('')
  const [selectedSupplier, setSelectedSupplier] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [newUsdRate, setNewUsdRate] = useState(usdRate)
  const [showCameraScanner, setShowCameraScanner] = useState(false)
  const [barcodeDetected, setBarcodeDetected] = useState('')
  const [orders, setOrders] = useState([])
  const [editingOrder, setEditingOrder] = useState(null)
  const [showReturnModal, setShowReturnModal] = useState(false)
  const [returnNote, setReturnNote] = useState('')
  const [returnItems, setReturnItems] = useState([])
  const [showEditModal, setShowEditModal] = useState(false)
  const [editItems, setEditItems] = useState([])
  const [editDiscount, setEditDiscount] = useState(0)
  const [editAmountPaid, setEditAmountPaid] = useState('')
  const [editPaymentMethod, setEditPaymentMethod] = useState('')
  const [editProductSearch, setEditProductSearch] = useState('')
  const [discount, setDiscount] = useState(0)
  const [paidAmount, setPaidAmount] = useState('')
  const [bonusItems, setBonusItems] = useState([])
  const [invoiceType, setInvoiceType] = useState('cash')
  const [activeTab, setActiveTab] = useState('pos')
  const printRef = useRef(null)

  const { scanning, manualScan } = useBarcodeScanner((scannedData) => addToCartFromScan(scannedData))

  useEffect(() => {
    fetchProducts()
    fetchClients()
    fetchSuppliers()
    fetchOrders()
  }, [])

  const fetchProducts = async () => {
    try {
      const res = await api.get('/products')
      setProducts(res.data)
    } catch { setProducts([]) }
  }

  const fetchClients = async () => {
    try {
      const res = await api.get('/clients')
      setClients(res.data)
    } catch { setClients([]) }
  }

  const fetchSuppliers = async () => {
    try {
      const res = await api.get('/suppliers')
      setSuppliers(res.data)
    } catch { setSuppliers([]) }
  }

  const fetchOrders = async () => {
    try {
      const res = await api.get('/orders')
      setOrders(res.data)
    } catch { setOrders([]) }
  }

  const addToCartFromScan = (scannedItem) => {
    if (!scannedItem) return
    addToCart(scannedItem.product || scannedItem)
  }

  const addToCart = (product) => {
    if (product.quantity <= 0) {
      setMessage('هذا المنتج غير متوفر بالمخزن.')
      return
    }
    setCartItems((prev) => {
      const existing = prev.find((i) => i.product_id === product.id)
      if (existing) return prev.map((i) => i.product_id === product.id ? { ...i, quantity: i.quantity + 1 } : i)
      return [...prev, { product_id: product.id, name: product.name, price: parseFloat(product.price), quantity: 1 }]
    })
  }

  const updateQuantity = (id, qty) => {
    if (qty <= 0) { setCartItems((p) => p.filter((i) => i.product_id !== id)); return }
    setCartItems((p) => p.map((i) => i.product_id === id ? { ...i, quantity: qty } : i))
  }

  const updatePrice = (id, price) => {
    setCartItems((p) => p.map((i) => i.product_id === id ? { ...i, price: parseFloat(price || 0) } : i))
  }

  const getProduct = (id) => products.find(p => p.id === id)

  const getBonusInfo = (productId, qty) => {
    const p = getProduct(productId)
    if (!p || !p.bonus_threshold || !p.bonus_quantity) return null
    if (qty < p.bonus_threshold) return { threshold: p.bonus_threshold, bonus: p.bonus_quantity, earned: 0, nextAt: p.bonus_threshold - qty }
    const earned = Math.floor(qty / p.bonus_threshold) * p.bonus_quantity
    return { threshold: p.bonus_threshold, bonus: p.bonus_quantity, earned, nextAt: p.bonus_threshold - (qty % p.bonus_threshold) }
  }

  const removeItem = (id) => {
    setCartItems((p) => p.filter((i) => i.product_id !== id))
  }

  const subtotal = cartItems.reduce((s, i) => s + i.price * i.quantity, 0)
  const discountAmount = subtotal * (discount / 100)
  const total = subtotal - discountAmount

  const dueAmount = invoiceType === 'debt' ? Math.max(0, total - (parseFloat(paidAmount) || 0)) : 0

  const submitOrder = async () => {
    if (cartItems.length === 0) return setMessage('أضف منتجات للسلة أولاً.')
    if (!selectedSupplier) return setMessage('اختر المجهز أولاً.')
    if (invoiceType === 'debt' && !selectedClient) return setMessage('اختر العميل للفاتورة الآجلة.')
    setLoading(true)
    setMessage('')
    const paymentMethod = invoiceType === 'debt' ? (parseFloat(paidAmount) > 0 ? 'partial' : 'credit') : 'cash'
    try {
      await api.post('/orders', {
        supplier_id: selectedSupplier,
        client_id: selectedClient || null,
        payment_method: paymentMethod,
        amount_paid: parseFloat(paidAmount) || 0,
        discount_percent: discount,
        items: cartItems.map((i) => ({ product_id: i.product_id, quantity: i.quantity, price: i.price })),
      })
      const totalBonus = cartItems.reduce((s, i) => { const b = getBonusInfo(i.product_id, i.quantity); return s + (b?.earned || 0) }, 0)
      setCartItems([])
      setSelectedClient('')
      setSelectedSupplier('')
      setDiscount(0)
      setPaidAmount('')
      setMessage(totalBonus > 0 ? `✅ تم إرسال الطلبية (+${totalBonus} هدايا مجانية)` : '✅ تم إرسال الطلبية إلى المجهز بنجاح.')
      fetchOrders()
    } catch (err) {
      setMessage(err.response?.data?.message || 'فشل إنشاء الفاتورة.')
    } finally { setLoading(false) }
  }

  const handleReturnOrder = async () => {
    if (!editingOrder) return
    const selectedItems = returnItems.filter(i => i.qty > 0)
    if (selectedItems.length === 0) return setMessage('اختر أصنافاً للإرجاع أولاً.')
    try {
      await api.post(`/orders/${editingOrder.id}/return`, {
        note: returnNote,
        items: selectedItems.map(i => ({
          product_id: i.product_id,
          quantity: i.qty,
          is_damaged: i.is_damaged,
        })),
      })
      setShowReturnModal(false)
      setReturnNote('')
      setReturnItems([])
      setMessage('✅ تم الإرجاع بنجاح.')
      fetchOrders()
    } catch (err) {
      setMessage(err.response?.data?.message || 'فشل الإرجاع.')
    }
  }

  const openEditOrder = (order) => {
    const items = (order.orderItems || order.order_items || []).filter(i => !i.is_bonus)
    setEditingOrder(order)
    setEditItems(items.map(i => ({
      product_id: i.product_id,
      name: i.product?.name || 'منتج',
      quantity: i.quantity,
      price: i.price,
    })))
    setEditDiscount(parseFloat(order.discount_percent || 0))
    setEditAmountPaid(String(order.amount_paid || 0))
    setEditPaymentMethod(order.payment_method || 'cash')
    setEditProductSearch('')
    setShowEditModal(true)
  }

  const handleEditAddProduct = (product) => {
    if (editItems.some(i => i.product_id === product.id)) {
      setEditItems(prev => prev.map(i => i.product_id === product.id ? { ...i, quantity: i.quantity + 1 } : i))
    } else {
      setEditItems(prev => [...prev, { product_id: product.id, name: product.name, quantity: 1, price: parseFloat(product.price) }])
    }
    setEditProductSearch('')
  }

  const handleEditRemoveItem = (productId) => {
    setEditItems(prev => prev.filter(i => i.product_id !== productId))
  }

  const handleEditUpdateItem = (productId, field, value) => {
    setEditItems(prev => prev.map(i => i.product_id === productId ? { ...i, [field]: value } : i))
  }

  const handleSaveEdit = async () => {
    if (!editingOrder) return
    try {
      const items = editItems.filter(i => i.quantity > 0).map(i => ({
        product_id: i.product_id,
        quantity: i.quantity,
        price: parseFloat(i.price),
      }))
      await api.put(`/orders/${editingOrder.id}`, {
        items,
        discount_percent: editDiscount,
        amount_paid: parseFloat(editAmountPaid) || 0,
        payment_method: editPaymentMethod,
      })
      setShowEditModal(false)
      setEditingOrder(null)
      setMessage('✅ تم تعديل الفاتورة بنجاح.')
      fetchOrders()
    } catch (err) {
      setMessage(err.response?.data?.message || 'فشل تعديل الفاتورة.')
    }
  }

  const handleUpdateUsdRate = async () => {
    const res = await api.post('/settings/usd-rate', { rate: newUsdRate })
    if (res.data.success) {
      setUsdRate(parseFloat(newUsdRate))
      setMessage('تم تحديث سعر الدولار.')
    }
  }

  const printInvoice = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    const pharmacyName = user?.store_name || localStorage.getItem('dawmak_store_name') || localStorage.getItem('pharmacy_name') || user?.name || 'DAWMAK'
    const pharmacyAddress = user?.store_address || localStorage.getItem('dawmak_store_address') || localStorage.getItem('pharmacy_address') || ''
    const pharmacyPhone = localStorage.getItem('dawmak_store_phone') || localStorage.getItem('pharmacy_phone') || ''
    const now = new Date()
    const dateStr = now.toLocaleDateString('ar-IQ', { year: 'numeric', month: 'long', day: 'numeric' })
    const timeStr = now.toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })
    const invoiceNo = Math.floor(Math.random() * 100000)
    const clientName = selectedClient ? clients.find(c => String(c.id) === String(selectedClient))?.name || '' : ''
    const paidVal = parseFloat(paidAmount) || 0
    const supplierName = suppliers.find(s => String(s.id) === String(selectedSupplier))?.name || ''
    const printCartWithBonus = []
    cartItems.forEach(i => {
      const bonus = getBonusInfo(i.product_id, i.quantity)
      printCartWithBonus.push({ ...i, is_bonus: false })
      if (bonus && bonus.earned > 0) {
        printCartWithBonus.push({ product_id: i.product_id, name: i.name, quantity: bonus.earned, price: 0, is_bonus: true })
      }
    })
    const finalTotal = paidVal > 0 ? dueAmount : total
    const itemsRows = printCartWithBonus.map((i, idx) => `
      <tr${i.is_bonus ? ` class="bonus-row"` : ''}>
        <td>${idx + 1}</td>
        <td class="p-name">${i.name}${i.is_bonus ? ' <span class="gift">🎁 هدية</span>' : ''}</td>
        <td>${i.quantity}</td>
        <td>${i.is_bonus ? '<span class="free">مجاني</span>' : '$' + Number(i.price).toFixed(2)}</td>
        <td class="line-total">${i.is_bonus ? '0.00 $' : '$' + (i.price * i.quantity).toFixed(2)}</td>
      </tr>
    `).join('')

    const thead = `
      <thead>
        <tr>
          <th>#</th>
          <th style="text-align:right">المنتج</th>
          <th>الكمية</th>
          <th>السعر</th>
          <th>المجموع</th>
        </tr>
      </thead>`

    printWindow.document.write(`
      <html dir="rtl"><head><title>فاتورة #${String(invoiceNo).padStart(5, '0')}</title>
      <style>
        @page { margin: 1.4cm 1.2cm }
        * { box-sizing: border-box; margin: 0; padding: 0 }
        body { font-family: 'Segoe UI', 'Traditional Arabic', 'Amiri', 'Noto Naskh Arabic', Tahoma, Arial, sans-serif; color: #1f2937; background: #fff; font-size: 13.5px; line-height: 1.6 }
        .invoice-wrapper { max-width: 820px; margin: 0 auto; padding: 34px 40px; background: #fff; border-radius: 14px; border: 1px solid #eef1f6; box-shadow: 0 1px 2px rgba(15,23,42,.04) }

        /* Header */
        .header { text-align: center; padding: 6px 0 24px; margin-bottom: 22px; border-bottom: 2px solid #e5e9f2; position: relative }
        .header .header-logo-wrap { position: absolute; top: 0; right: 0; display: flex; align-items: center; gap: 10px; direction: ltr }
        .header .mini-logo { width: 34px; height: 34px; object-fit: contain; border-radius: 9px }
        .header .brand-col { display: flex; flex-direction: column; line-height: 1.1 }
        .header .brand { font-size: 13px; font-weight: 900; color: #2563eb; letter-spacing: 3px }
        .header .brand-site { font-size: 8.5px; font-weight: 700; color: #94a3b8; letter-spacing: 1.5px; text-decoration: none }
        .header h1 { font-size: 34px; font-weight: 900; color: #0f2557; line-height: 1.2 }
        .header .subtitle { font-size: 13px; color: #64748b; margin-top: 5px }
        .header .phone { font-size: 13px; color: #2563eb; font-weight: 700; direction: ltr; display: inline-block; margin-top: 5px }

        /* Meta band */
        .meta-band { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; padding: 14px 18px; background: linear-gradient(135deg,#f5f8ff,#eef3ff); border: 1px solid #e0e8ff; border-radius: 12px }
        .meta-item { display: flex; flex-direction: column; gap: 2px }
        .meta-item .label { font-size: 10.5px; color: #7c8db5; font-weight: 600 }
        .meta-item .value { font-size: 13.5px; color: #0f2557; font-weight: 800 }
        .badge { display: inline-block; padding: 6px 16px; border-radius: 999px; font-size: 12px; font-weight: 800 }
        .badge-cash { background: #d1fae5; color: #047857 }
        .badge-partial { background: #fef3c7; color: #b45309 }
        .badge-debt { background: #fee2e2; color: #b91c1c }

        /* Table */
        .tbl-wrap { margin-bottom: 18px }
        table { width: 100%; border-collapse: collapse }
        thead th { background: #0f2557; color: #fff; padding: 12px 12px; font-size: 12.5px; font-weight: 700 }
        thead th:first-child { border-radius: 0 8px 0 0 }
        thead th:last-child { border-radius: 8px 0 0 0 }
        tbody td { padding: 11px 12px; border-bottom: 1px solid #edf1f7; text-align: center }
        td.p-name { text-align: right; font-weight: 600; color: #1f2937 }
        td.line-total { font-weight: 800; color: #0f2557 }
        tbody tr.bonus-row { background: #f0fdf4 }
        tr.bonus-row td { color: #047857 }
        .gift { display: inline-block; margin-inline-start: 6px; padding: 1px 8px; background: #dcfce7; color: #047857; border-radius: 999px; font-size: 10.5px; font-weight: 700; vertical-align: middle }
        .free { color: #047857; font-weight: 700 }

        /* Bonus summary */
        .bonus-summary { text-align: center; padding: 11px; margin-bottom: 16px; background: #f0fdf4; border: 1px dashed #6ee7b7; border-radius: 10px; color: #047857; font-weight: 700; font-size: 13.5px }

        /* Totals */
        .totals { width: 330px; margin-right: auto; margin-bottom: 8px; padding: 18px 22px; background: #fafbfe; border: 1px solid #eef1f6; border-radius: 12px }
        .totals .total-row { display: flex; justify-content: space-between; align-items: center; padding: 7px 0; font-size: 13.5px }
        .totals .total-label { color: #64748b }
        .totals .total-amount { font-weight: 700; color: #334155 }
        .totals .total-amount.discount { color: #dc2626 }
        .totals .total-amount.paid { color: #16a34a }
        .totals .grand-total-row { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; padding-top: 12px; border-top: 2px solid #0f2557 }
        .grand-total-label { font-size: 16px; font-weight: 800; color: #0f2557 }
        .grand-total-amount { font-size: 22px; font-weight: 800; color: #2563eb }
        .iqd-row { text-align: left; font-size: 12px; color: #64748b; margin-top: 6px; font-weight: 600 }

        /* Footer */
        .footer { text-align: center; margin-top: 22px; padding-top: 16px; border-top: 1px solid #eef1f6; font-size: 12px; color: #94a3b8 }
        .footer .thanks { font-size: 17px; color: #0f2557; font-weight: 800; margin-bottom: 3px }
        .footer .meta { font-size: 11px; color: #a5b1c6; margin-top: 4px }

        /* Stamp */
        .stamp-area { text-align: left; margin-top: 28px }
        .stamp-area .stamp-line { width: 170px; border-top: 1.5px solid #0f2557; margin-right: auto; margin-bottom: 6px }
        .stamp-area .stamp-label { font-size: 11px; color: #64748b; text-align: center }

        @media print {
          .invoice-wrapper { border: none; box-shadow: none; padding: 0; border-radius: 0 }
          thead th:first-child { border-radius: 0 }
          thead th:last-child { border-radius: 0 }
        }
      </style>
      </head><body>
      <div class="invoice-wrapper">
        <div class="header">
          <span class="header-logo-wrap">
            <img class="mini-logo" src="/logo.png" alt="DAWMAK" />
            <span class="brand-col">
              <span class="brand">DAWMAK</span>
              <a class="brand-site" href="https://dawmak.com" target="_blank">DAWMAK.COM</a>
            </span>
          </span>
          <h1>${pharmacyName}</h1>
          ${pharmacyAddress ? `<p class="subtitle">${pharmacyAddress}</p>` : ''}
          ${pharmacyPhone ? `<p class="phone">📞 ${pharmacyPhone}</p>` : ''}
        </div>

        <div class="meta-band">
          <div class="meta-item"><span class="label">رقم الفاتورة</span><span class="value">#${String(invoiceNo).padStart(5, '0')}</span></div>
          <div class="meta-item"><span class="label">التاريخ</span><span class="value">${dateStr}</span></div>
          <div class="meta-item"><span class="label">الوقت</span><span class="value">${timeStr}</span></div>
          ${clientName ? `<div class="meta-item"><span class="label">العميل</span><span class="value">${clientName}</span></div>` : ''}
          ${supplierName ? `<div class="meta-item"><span class="label">المجهز</span><span class="value">${supplierName}</span></div>` : ''}
          <div class="meta-item"><span class="label">نوع الدفع</span><span class="badge ${invoiceType === 'cash' ? 'badge-cash' : paidVal > 0 ? 'badge-partial' : 'badge-debt'}">${invoiceType === 'cash' ? '💰 نقدي' : paidVal > 0 ? '💳 دفعة' : '📋 آجل'}</span></div>
        </div>

        <div class="tbl-wrap">
          <table>
            ${thead}
            <tbody>
              ${itemsRows}
            </tbody>
          </table>
        </div>

        ${(() => { const tb = cartItems.reduce((s, i) => { const b = getBonusInfo(i.product_id, i.quantity); return s + (b?.earned || 0) }, 0); return tb > 0 ? `<div class="bonus-summary">🎁 الهدايا: ${tb} قطعة مجانية</div>` : '' })()}

        <div class="totals">
          <div class="total-row">
            <span class="total-label">المجموع الفرعي</span>
            <span class="total-amount">$${subtotal.toFixed(2)}</span>
          </div>
          ${discount > 0 ? `
          <div class="total-row">
            <span class="total-label">الخصم (${discount}%)</span>
            <span class="total-amount discount">-$${discountAmount.toFixed(2)}</span>
          </div>` : ''}
          ${paidVal > 0 ? `
          <div class="total-row">
            <span class="total-label">المبلغ المدفوع</span>
            <span class="total-amount paid">-$${paidVal.toFixed(2)}</span>
          </div>` : ''}
          <div class="grand-total-row">
            <span class="grand-total-label">${paidVal > 0 ? 'المتبقي' : 'الإجمالي'}</span>
            <span class="grand-total-amount">$${finalTotal.toFixed(2)}</span>
          </div>
          <div class="iqd-row">دينار عراقي: ${(finalTotal * usdRate).toFixed(0)} د.ع</div>
        </div>

        <div class="footer">
          <div class="thanks">شكراً لتسوقكم معنا</div>
          <p>نتمنى لكم دوام الصحة والعافية</p>
          <p class="meta">تم بواسطة: ${user?.name || 'النظام'} | ${dateStr} ${timeStr}</p>
        </div>

        <div class="stamp-area">
          <div class="stamp-line"></div>
          <div class="stamp-label">ختم النشاط</div>
        </div>
      </div>
      </body></html>
    `)
    printWindow.document.close()
    printWindow.focus()
    setTimeout(() => printWindow.print(), 400)
  }

  const startCameraScan = () => {
    setBarcodeDetected('')
    setMessage('جاري تشغيل الكاميرا...')
    const container = document.getElementById('barcode-reader')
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
        try {
          const res = await api.get(`/products/by-barcode/${code}`)
          addToCart(res.data.product || res.data)
          setMessage(`✓ تمت الإضافة: ${(res.data.product || res.data).name}`)
          setShowCameraScanner(false)
        } catch { setMessage(`الباركود ${code} غير مسجل`); Quagga.start() }
      })
    })
  }

  const stopCameraScan = () => {
    try { Quagga.offDetected(); Quagga.stop() } catch {}
  }

  useEffect(() => {
    if (showCameraScanner) {
      // Auto-start scanning as soon as the modal is visible instead of
      // waiting for the user to press "إعادة المسح" first.
      const t = setTimeout(startCameraScan, 150)
      return () => { clearTimeout(t); stopCameraScan() }
    }
    return undefined
  }, [showCameraScanner])

  const filteredProducts = products.filter((p) => {
    const t = `${p.name} ${p.scientific_name || ''} ${p.barcode || ''}`.toLowerCase()
    return t.includes(searchTerm.toLowerCase())
  })

  const statusLabels = { pending: 'قيد الانتظار', completed: 'مكتمل', returned: 'مرتجع', cancelled: 'ملغي' }
  const statusColors = { pending: 'bg-yellow-100 text-yellow-800', completed: 'bg-green-100 text-green-800', returned: 'bg-red-100 text-red-800', cancelled: 'bg-gray-100 text-gray-800' }

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-4" dir="rtl">
      <style>{`#barcode-reader video,#barcode-reader canvas{width:100%!important;height:auto!important;display:block}#barcode-reader canvas.drawingBuffer{position:absolute;top:0;left:0;width:100%!important;height:100%!important}`}</style>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {[['pos', 'نقطة البيع'], ['orders', 'الفواتير']].map(([id, label]) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={`px-5 py-2.5 rounded-t-xl font-bold text-sm transition border-b-2 -mb-px ${
              activeTab === id
                ? 'border-accent-500 text-accent-700 dark:text-accent-300 bg-accent-50 dark:bg-accent-900/20'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {message && (
        <div className={`px-4 py-3 rounded-xl border text-sm font-semibold ${
          message.includes('✅') ? 'bg-success-50 border-success-200 text-success-800 dark:bg-success-900/30 dark:text-success-300'
          : message.includes('فشل') || message.includes('اختر') || message.includes('أضف') ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/30 dark:text-red-300'
          : 'bg-accent-50 border-accent-200 text-accent-800 dark:bg-accent-900/30 dark:text-accent-300'}`}>
          {message}
        </div>
      )}

      {activeTab === 'pos' && (
        <div className="flex flex-col lg:flex-row gap-5">
          {/* Left: Products */}
          <section className="flex-1 min-w-0 space-y-4">
            <div className="card card-pad">
              <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
                <div>
                  <h1 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white">نقطة البيع</h1>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">مسح، بيع، إتمام — سريع وبدون تعقيد</p>
                </div>
                <span className="badge badge-success">متصلة بالمخزون</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input type="text" placeholder="ابحث عن منتج أو باركود..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                    className="input pr-10" />
                </div>
                <button onClick={() => setShowCameraScanner(true)} className="btn-primary btn-md shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9zM15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  مسح باركود
                </button>
              </div>
              <div className="flex items-center gap-3 mt-2.5 text-xs text-gray-400 dark:text-gray-500">
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${scanning ? 'bg-success-500 animate-pulse' : 'bg-gray-300 dark:bg-gray-600'}`} />
                  {scanning ? 'الماسح يعمل... جارٍ البحث' : 'الماسح الضوئي (USB) تلقائي'}
                </span>
              </div>
            </div>

            <div className="card card-pad">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-base font-black text-gray-900 dark:text-white">المنتجات</h3>
                <span className="badge badge-neutral">{filteredProducts.length} منتج</span>
              </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-[58vh] overflow-y-auto pr-1">
                  {filteredProducts.map((p) => {
                    const out = p.quantity <= 0
                    return (
                    <button key={p.id} onClick={() => addToCart(p)} disabled={out}
                      className={`p-3 border rounded-xl text-right transition text-sm relative ${out
                        ? 'bg-gray-50 dark:bg-gray-800 opacity-50 cursor-not-allowed'
                        : 'bg-white dark:bg-gray-700 border-gray-200 dark:border-gray-600 hover:border-accent-400 hover:shadow-md hover:-translate-y-px'}`}>
                      {p.bonus_threshold > 0 && p.bonus_quantity > 0 && (
                        <span className="absolute -top-1.5 -left-1.5 bg-success-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-lg">هدية {p.bonus_quantity}</span>
                      )}
                      <div className="font-bold text-sm text-gray-900 dark:text-white truncate">{p.name}</div>
                      <div className="text-accent-700 dark:text-accent-300 font-black mt-0.5">${parseFloat(p.price).toFixed(2)}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">د.ع {(parseFloat(p.price) * usdRate).toFixed(0)}</div>
                      {p.bonus_threshold > 0 && p.bonus_quantity > 0 && (
                        <div className="text-[10px] text-success-700 dark:text-success-300 font-bold mt-0.5">اشتري {p.bonus_threshold} + {p.bonus_quantity} مجاني</div>
                      )}
                      <div className={`text-xs mt-1 font-semibold ${out ? 'text-gray-400' : p.quantity <= (p.minimum_stock_threshold || 0) ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'}`}>المتوفر: {p.quantity}</div>
                    </button>
                  )})}
              </div>
            </div>
          </section>

          {/* Right: Cart (sticky) */}
          <aside className="w-full lg:w-[380px] xl:w-[420px] shrink-0 lg:sticky lg:top-20 self-start">
            <div className="card card-pad flex flex-col h-full">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                  <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
                  السلة
                </h3>
                <div className="flex items-center gap-2">
                  <span className="badge badge-neutral">{cartItems.reduce((s, i) => s + i.quantity, 0)} قطعة</span>
                  {cartItems.length > 0 && (
                    <button onClick={() => setCartItems([])} className="text-gray-300 hover:text-red-500 transition-colors" title="مسح السلة">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  )}
                </div>
              </div>

              {cartItems.length === 0 ? (
                <div className="text-center py-12">
                  <svg className="w-12 h-12 mx-auto text-gray-200 dark:text-gray-700 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4" /></svg>
                  <p className="text-gray-400 dark:text-gray-500 text-sm font-semibold">السلة فارغة</p>
                  <p className="text-xs text-gray-400 mt-1">اختر منتجات أو امسح باركود</p>
                </div>
              ) : (
                <div className="flex-1 space-y-2 max-h-[34vh] lg:max-h-[28vh] overflow-y-auto mb-4">
                    {cartItems.map((item) => {
                      const bonus = getBonusInfo(item.product_id, item.quantity)
                      return (
                      <div key={item.product_id} className="p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700">
                        <div className="flex justify-between items-start">
                          <div className="text-sm font-semibold text-gray-900 dark:text-white truncate flex-1">{item.name}</div>
                          <button onClick={() => removeItem(item.product_id)} className="text-gray-300 hover:text-red-500 transition-colors text-xs px-1" aria-label="حذف">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                          </button>
                        </div>
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <button onClick={() => updateQuantity(item.product_id, item.quantity - 1)} className="w-7 h-7 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 rounded-lg font-bold hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors">−</button>
                            <input type="number" value={item.quantity} onChange={(e) => updateQuantity(item.product_id, parseInt(e.target.value) || 1)}
                              className="w-11 text-center text-sm border border-gray-300 dark:border-gray-600 rounded-lg py-1 dark:bg-gray-800 dark:text-white" min="1" />
                            <button onClick={() => updateQuantity(item.product_id, item.quantity + 1)} className="w-7 h-7 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 rounded-lg font-bold hover:bg-success-50 hover:text-success-600 hover:border-success-200 transition-colors">+</button>
                          </div>
                          <div className="flex items-center gap-1 mr-auto">
                            <span className="text-xs text-gray-500">$</span>
                            <input type="number" step="0.01" value={item.price} onChange={(e) => updatePrice(item.product_id, e.target.value)}
                              className="w-16 text-center text-sm border border-gray-300 dark:border-gray-600 rounded-lg py-1 dark:bg-gray-800 dark:text-white" />
                          </div>
                          <span className="text-sm font-bold text-accent-700 dark:text-accent-300" dir="ltr">${(item.price * item.quantity).toFixed(2)}</span>
                        </div>
                        {bonus && bonus.earned > 0 && (
                          <div className="mt-1.5 px-2 py-1 bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 rounded-lg text-xs font-bold text-success-700 dark:text-success-300 flex items-center gap-1.5">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                            +{bonus.earned} مجاني ({item.quantity}+{bonus.earned}={item.quantity + bonus.earned})
                          </div>
                        )}
                        {bonus && bonus.earned === 0 && (
                          <div className="mt-1.5 text-[11px] text-gray-400 font-medium">
                            أضف {bonus.nextAt} أخرى لتحصل على {bonus.bonus} مجاني
                          </div>
                        )}
                      </div>
                    )})}
                </div>
              )}

              {/* Totals & Discount */}
              <div className="border-t border-gray-100 dark:border-gray-700 pt-3 space-y-1.5 text-sm">
                {cartItems.some(i => { const b = getBonusInfo(i.product_id, i.quantity); return b && b.earned > 0 }) && (
                  <div className="text-xs text-success-700 dark:text-success-300 font-bold bg-success-50 dark:bg-success-900/30 p-2 rounded-lg text-center">
                    {cartItems.reduce((s, i) => { const b = getBonusInfo(i.product_id, i.quantity); return s + (b?.earned || 0) }, 0)} هدايا مجانية مضمنة
                  </div>
                )}
                <div className="flex justify-between text-gray-500 dark:text-gray-400"><span>المجموع</span><span dir="ltr">${subtotal.toFixed(2)}</span></div>
                <div className="flex justify-between items-center text-gray-500 dark:text-gray-400">
                  <span>الخصم (%)</span>
                  <div className="flex items-center gap-2">
                    <input type="number" min="0" max="100" value={discount} onChange={(e) => setDiscount(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                      className="w-20 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-lg text-center text-sm dark:bg-gray-800 dark:text-white" />
                    <span className="text-xs text-gray-400">-${discountAmount.toFixed(2)}</span>
                  </div>
                </div>
                <div className="flex justify-between items-baseline pt-1">
                  <span className="font-bold text-gray-900 dark:text-white">الإجمالي</span>
                  <span className="text-2xl font-black text-accent-700 dark:text-accent-300">د.ع {(total * usdRate).toFixed(0)}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-400"><span>بالدولار</span><span dir="ltr">${total.toFixed(2)}</span></div>
              </div>

              {/* Supplier, Invoice Type & Client */}
              <div className="border-t border-gray-100 dark:border-gray-700 pt-3 mt-3 space-y-2.5">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400">المجهز (لطلب التوريد)</label>
                <select value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)} className="select">
                  <option value="">اختر المجهز...</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setInvoiceType('cash')} className={`py-2.5 rounded-xl border text-sm font-bold transition-all ${invoiceType === 'cash' ? 'bg-accent-600 border-accent-600 text-white shadow-sm' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-accent-300'}`}>كاش</button>
                  <button onClick={() => setInvoiceType('debt')} className={`py-2.5 rounded-xl border text-sm font-bold transition-all ${invoiceType === 'debt' ? 'bg-accent-600 border-accent-600 text-white shadow-sm' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-accent-300'}`}>دين</button>
                </div>

                {invoiceType === 'debt' && (
                  <div className="space-y-2.5">
                    <select value={selectedClient} onChange={(e) => setSelectedClient(e.target.value)} className="select">
                      <option value="">اختر العميل (للأجل)</option>
                      {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <div className="flex gap-2 items-center">
                      <label className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">المقدم</label>
                      <input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)}
                        placeholder="0.00" className="input" />
                    </div>
                    {dueAmount > 0 && (
                      <div className="badge badge-danger w-full justify-center py-2">المتبقي: ${dueAmount.toFixed(2)} (د.ع {(dueAmount * usdRate).toFixed(0)})</div>
                    )}
                  </div>
                )}
                {invoiceType === 'cash' && (
                  <div>
                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">المبلغ المدفوع</label>
                    <input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)}
                      placeholder="0.00" className="input" />
                  </div>
                )}

                <button onClick={submitOrder} disabled={loading || cartItems.length === 0 || !selectedSupplier}
                  className="w-full btn-success btn-lg !py-4 text-base shadow-elevated">
                  {loading ? 'جارٍ الإرسال...' : `إرسال الطلبية — ${total.toFixed(2)}$`}
                </button>
                {cartItems.length > 0 && (
                  <button onClick={printInvoice} className="w-full btn-outline btn-md">طباعة الفاتورة</button>
                )}
              </div>
            </div>

            {/* USD Rate */}
            {user?.role !== 'cashier' && (
              <div className="card card-pad mt-4">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">سعر الدولار</h3>
                <div className="flex gap-2">
                  <input type="number" value={newUsdRate} onChange={(e) => setNewUsdRate(e.target.value)}
                    className="input flex-1" />
                  <button onClick={handleUpdateUsdRate} className="btn-primary btn-md shrink-0">تحديث</button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold">📋 الفواتير</h3>
            <span className="text-sm text-gray-500">{orders.length} فاتورة</span>
          </div>
          {orders.length === 0 ? (
            <p className="text-gray-400 text-center py-8">لا توجد فواتير بعد</p>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {orders.map((order) => (
                <div key={order.id} className="border border-gray-200 rounded-xl p-4 hover:bg-gray-50 transition">
                  <div className="flex justify-between items-start flex-wrap gap-2">
                    <div>
                      <span className="font-bold text-gray-900">فاتورة #{order.id}</span>
                      <span className={`mr-2 px-2 py-0.5 rounded-full text-xs font-semibold ${statusColors[order.status] || 'bg-gray-100'}`}>
                        {statusLabels[order.status] || order.status}
                      </span>
                      <span className="mr-2 text-xs text-gray-500">{new Date(order.created_at).toLocaleString('ar')}</span>
                    </div>
                    <div className="text-left">
                      <div className="font-bold text-yellow-700">${parseFloat(order.total_amount || 0).toFixed(2)}</div>
                      <div className="text-xs text-gray-500">د.ع {(parseFloat(order.total_amount || 0) * usdRate).toFixed(0)}</div>
                    </div>
                  </div>
                  {order.client && <div className="text-xs text-gray-500 mt-1">👤 {order.client.name}</div>}
                  {order.payment_type === 'debt' && <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">دين</span>}
                  {order.status !== 'returned' && order.status !== 'cancelled' && (
                    <div className="flex gap-2 mt-2">
                      <button onClick={() => openEditOrder(order)}
                        className="text-xs bg-blue-100 text-blue-700 px-3 py-1 rounded-lg font-semibold hover:bg-blue-200 transition">✏️ تعديل</button>
                      <button onClick={() => {
                        const items = (order.orderItems || order.order_items || []).filter(i => !i.is_bonus)
                        setEditingOrder(order);
                        setReturnItems(items.map(i => ({
                          product_id: i.product_id,
                          name: i.product?.name || i.name || 'منتج',
                          quantity: i.quantity,
                          price: i.price,
                          qty: i.quantity,
                          is_damaged: false,
                        })));
                        setShowReturnModal(true)
                      }}
                        className="text-xs text-red-600 hover:text-red-800 font-semibold">🔄 إرجاع</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Camera Scanner Modal */}
      {showCameraScanner && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => { stopCameraScan(); setShowCameraScanner(false) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-xl font-black text-gray-900">📷 مسح باركود</h3>
              <button onClick={() => { stopCameraScan(); setShowCameraScanner(false) }} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 rounded-lg text-2xl">×</button>
            </div>
            <div className="p-6 space-y-4">
              <div id="barcode-reader" className="w-full rounded-xl bg-gray-900 overflow-hidden" style={{ minHeight: '280px', position: 'relative' }} />
              {barcodeDetected && <div className="bg-green-100 text-green-700 p-3 rounded-xl text-center font-bold">{barcodeDetected}</div>}
              <div className="flex gap-2">
                <input type="text" placeholder="أدخل الباركود يدوياً..." value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="flex-1 px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:border-yellow-500" />
                <button onClick={() => { manualScan(searchTerm); setShowCameraScanner(false) }}
                  className="px-4 py-3 bg-yellow-500 text-gray-900 rounded-xl font-bold">بحث</button>
              </div>
              <button onClick={startCameraScan} className="w-full px-4 py-3 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 rounded-xl font-bold hover:opacity-90">🔄 إعادة المسح</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowEditModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 flex justify-between items-center sticky top-0 bg-white rounded-t-2xl">
              <h3 className="text-xl font-bold">✏️ تعديل الفاتورة #{editingOrder?.id}</h3>
              <button onClick={() => setShowEditModal(false)} className="text-gray-500 hover:text-gray-700 p-2 hover:bg-gray-100 rounded-xl text-2xl">×</button>
            </div>
            <div className="p-6 space-y-4">
              {/* Add product */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">إضافة منتج</label>
                <div className="flex gap-2">
                  <input type="text" placeholder="ابحث عن منتج..." value={editProductSearch}
                    onChange={(e) => setEditProductSearch(e.target.value)}
                    className="flex-1 p-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:border-yellow-500" />
                </div>
                {editProductSearch && (
                  <div className="mt-2 border border-gray-200 rounded-xl max-h-40 overflow-y-auto">
                    {products.filter(p => p.name.toLowerCase().includes(editProductSearch.toLowerCase())).slice(0, 10).map(p => (
                      <button key={p.id} onClick={() => handleEditAddProduct(p)}
                        className="w-full text-right px-4 py-3 hover:bg-yellow-50 border-b border-gray-100 text-sm font-semibold flex justify-between">
                        <span>{p.name}</span>
                        <span className="text-yellow-700">${parseFloat(p.price).toFixed(2)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Items */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-gray-700">الأصناف</label>
                {editItems.length === 0 ? (
                  <p className="text-gray-400 text-center py-4 text-sm">لا توجد أصناف</p>
                ) : (
                  editItems.map((item, idx) => (
                    <div key={item.product_id} className="bg-gray-50 rounded-xl p-3 border border-gray-200 flex items-center gap-3">
                      <span className="font-semibold text-sm flex-1 truncate">{item.name}</span>
                      <div className="flex items-center gap-1">
                        <button onClick={() => handleEditUpdateItem(item.product_id, 'quantity', Math.max(0, item.quantity - 1))}
                          className="w-7 h-7 bg-gray-200 rounded-lg text-sm font-bold hover:bg-gray-300">-</button>
                        <input type="number" value={item.quantity} onChange={(e) => handleEditUpdateItem(item.product_id, 'quantity', parseInt(e.target.value) || 0)}
                          className="w-12 text-center text-sm border border-gray-300 rounded-lg p-1" min="0" />
                        <button onClick={() => handleEditUpdateItem(item.product_id, 'quantity', item.quantity + 1)}
                          className="w-7 h-7 bg-gray-200 rounded-lg text-sm font-bold hover:bg-gray-300">+</button>
                      </div>
                      <input type="number" step="0.01" value={item.price}
                        onChange={(e) => handleEditUpdateItem(item.product_id, 'price', e.target.value)}
                        className="w-16 text-center text-sm border border-gray-300 rounded-lg p-1" />
                      <span className="text-xs text-gray-500 w-16 text-left">${(item.price * item.quantity).toFixed(2)}</span>
                      <button onClick={() => handleEditRemoveItem(item.product_id)}
                        className="text-red-500 hover:text-red-700 text-sm px-1">✕</button>
                    </div>
                  ))
                )}
              </div>

              {/* Totals */}
              <div className="bg-gray-50 rounded-xl p-4 space-y-2 border border-gray-200">
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">الخصم %</label>
                  <input type="number" min="0" max="100" value={editDiscount}
                    onChange={(e) => setEditDiscount(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                    className="w-16 p-2 border border-gray-300 rounded-lg text-sm text-center" />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">المبلغ المدفوع</label>
                  <input type="number" step="0.01" value={editAmountPaid}
                    onChange={(e) => setEditAmountPaid(e.target.value)}
                    className="w-24 p-2 border border-gray-300 rounded-lg text-sm text-center" />
                </div>
                <div className="flex gap-2">
                  {['cash', 'credit', 'partial'].map(m => (
                    <button key={m} onClick={() => setEditPaymentMethod(m)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition ${editPaymentMethod === m ? (m === 'cash' ? 'bg-green-600 text-white' : m === 'credit' ? 'bg-red-600 text-white' : 'bg-yellow-600 text-white') : 'bg-gray-100 text-gray-600'}`}>
                      {m === 'cash' ? 'نقدي' : m === 'credit' ? 'آجل' : 'جزئي'}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between text-lg font-bold border-t pt-2">
                  <span>الإجمالي</span>
                  <span>${(() => {
                    const sub = editItems.reduce((s, i) => s + i.price * i.quantity, 0)
                    return (sub - sub * editDiscount / 100).toFixed(2)
                  })()}</span>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowEditModal(false)} className="flex-1 py-3 border border-gray-300 rounded-xl font-bold text-gray-700 hover:bg-gray-50">إلغاء</button>
                <button onClick={handleSaveEdit} disabled={editItems.filter(i => i.quantity > 0).length === 0}
                  className="flex-1 py-3 bg-gradient-to-r from-blue-500 to-indigo-600 text-white rounded-xl font-bold hover:shadow-lg disabled:opacity-50">
                  حفظ التعديلات
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Return Modal */}
      {showReturnModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowReturnModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 flex justify-between items-center sticky top-0 bg-white rounded-t-2xl">
              <h3 className="text-xl font-bold">🔄 إرجاع الطلب #{editingOrder?.id}</h3>
              <button onClick={() => setShowReturnModal(false)} className="text-gray-500 hover:text-gray-700 p-2 hover:bg-gray-100 rounded-xl text-2xl">×</button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-gray-500">حدد الكمية المراد إرجاعها لكل صنف. الأصناف التالفة لا ترجع للمخزن.</p>
              <div className="space-y-3">
                {returnItems.map((item, idx) => (
                  <div key={item.product_id} className="bg-gray-50 rounded-xl p-4 border border-gray-200">
                    <div className="flex justify-between items-start mb-2">
                      <span className="font-bold text-gray-900">{item.name}</span>
                      <span className="text-sm text-gray-500">${parseFloat(item.price).toFixed(2)}</span>
                    </div>
                    <div className="flex items-center gap-4 flex-wrap">
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-gray-600">الكمية:</label>
                        <div className="flex items-center gap-1">
                          <button onClick={() => {
                            const newItems = [...returnItems]
                            newItems[idx].qty = Math.max(0, item.qty - 1)
                            setReturnItems(newItems)
                          }} className="w-7 h-7 bg-gray-200 rounded-lg text-sm font-bold hover:bg-gray-300">-</button>
                          <span className="w-10 text-center font-bold">{item.qty}</span>
                          <button onClick={() => {
                            const newItems = [...returnItems]
                            newItems[idx].qty = Math.min(item.quantity, item.qty + 1)
                            setReturnItems(newItems)
                          }} className="w-7 h-7 bg-gray-200 rounded-lg text-sm font-bold hover:bg-gray-300">+</button>
                        </div>
                        <span className="text-xs text-gray-400">/ {item.quantity}</span>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={item.is_damaged} onChange={() => {
                          const newItems = [...returnItems]
                          newItems[idx].is_damaged = !item.is_damaged
                          setReturnItems(newItems)
                        }} className="w-4 h-4 text-red-600 rounded" />
                        <span className="text-sm text-red-600 font-semibold">تالف</span>
                      </label>
                      {item.qty > 0 && (
                        <span className="text-sm font-bold text-green-600">قيمة: ${(item.price * item.qty).toFixed(2)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {returnItems.some(i => i.qty > 0) && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm">
                  <div className="flex justify-between font-bold">
                    <span>إجمالي قيمة المرتجع:</span>
                    <span className="text-blue-700">${returnItems.reduce((s, i) => s + i.price * i.qty, 0).toFixed(2)}</span>
                  </div>
                  {editingOrder?.payment_method === 'credit' || editingOrder?.payment_method === 'partial' ? (
                    <div className="text-blue-600 mt-1">
                      سيتم تخفيض الدين بنسبة قيمة المرتجع
                    </div>
                  ) : null}
                  {returnItems.some(i => i.is_damaged && i.qty > 0) && (
                    <div className="text-red-600 mt-1">
                      الأصناف التالفة ستُخصم من المخزون ولن ترجع إليه
                    </div>
                  )}
                </div>
              )}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">سبب الإرجاع</label>
                <textarea value={returnNote} onChange={(e) => setReturnNote(e.target.value)} placeholder="اختياري..."
                  className="w-full p-3 border border-gray-300 rounded-lg" rows={2} />
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowReturnModal(false)} className="flex-1 py-3 border border-gray-300 rounded-xl font-bold text-gray-700 hover:bg-gray-50">إلغاء</button>
                <button onClick={handleReturnOrder} disabled={!returnItems.some(i => i.qty > 0)}
                  className="flex-1 py-3 bg-gradient-to-r from-red-500 to-rose-600 text-white rounded-xl font-bold hover:shadow-lg disabled:opacity-50">
                  تأكيد الإرجاع
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PosSystem
