import { useState, useEffect, useRef } from 'react'
import axios from '../axios.js'
import { useBarcodeScanner } from '../hooks/useBarcodeScanner'
import Tesseract from 'tesseract.js'
import { fmtIQD } from '../utils/money.js'

function Inventory({ user, discounts, setDiscounts, invoices, setInvoices, usdRate, initialTab = 'inventory' }) {
  const [products, setProducts] = useState([])
  const [clients, setClients] = useState([])
  const [marketplaceListings, setMarketplaceListings] = useState([])
  const [preparers, setPreparers] = useState([])
  const [showAddPreparerModal, setShowAddPreparerModal] = useState(false)
  const [showEditPreparerModal, setShowEditPreparerModal] = useState(null)
  const [preparerForm, setPreparerForm] = useState({
    name: '',
    phone: '',
  })
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const activeTab = initialTab
  const [showAddProductModal, setShowAddProductModal] = useState(false)
  const [showEditProductModal, setShowEditProductModal] = useState(null)
  const [showAddClientModal, setShowAddClientModal] = useState(false)
  const [showInvoiceModal, setShowInvoiceModal] = useState(false)
  const [showAddListingModal, setShowAddListingModal] = useState(false)
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false)
  const [barcodeScanning, setBarcodeScanning] = useState(false)
  const [barcodeDetected, setBarcodeDetected] = useState('')
  const [listingForm, setListingForm] = useState({
    product_id: '',
    marketplace_price: '',
    discount_percent: '',
    quantity_for_sale: '',
    bonus_quantity: '',
    description: '',
  })
  const [productForm, setProductForm] = useState({
    name: '',
    scientific_name: '',
    price: '',
    quantity: '',
    expiry_date: '',
    bonus_quantity: '',
    bonus_threshold: '',
    barcode: '',
    image_path: '',
  })
  const [productImage, setProductImage] = useState(null)
  const [inventorySearch, setInventorySearch] = useState('')
  const [inventoryFilter, setInventoryFilter] = useState('all')
  const [barcodeQuery, setBarcodeQuery] = useState('')
  const [scanMessage, setScanMessage] = useState('')
  const [clientForm, setClientForm] = useState({
    name: '',
    email: '',
    phone: '',
    credit_limit: '10000',
    current_debt: '0',
    tier: 'Normal',
    notes: '',
  })
  const [invoiceForm, setInvoiceForm] = useState({
        customerName: '',
        customerPhone: '',
        customerLocation: '',
        preparer_id: '',
        items: [{ product_id: '', name: '', qty: 1, price: 0 }]
  })
  const [isDragging, setIsDragging] = useState(false)
  const [ocrLoading, setOcrLoading] = useState(false)
  const [ocrResult, setOcrResult] = useState(null)
  const fileInputRef = useRef(null)
  const videoRef = useRef(null)
  const scannerStreamRef = useRef(null)
  const scanIntervalRef = useRef(null)
  const { scanning, manualScan } = useBarcodeScanner()
  const [showPackageScanner, setShowPackageScanner] = useState(false)
  const [packageScanMode, setPackageScanMode] = useState('')
  const [packageScanning, setPackageScanning] = useState(false)
  const [packageImage, setPackageImage] = useState(null)
  const [packageScanError, setPackageScanError] = useState('')
  const [packageOcrRunning, setPackageOcrRunning] = useState(false)
  const packageVideoRef = useRef(null)
  const packageStreamRef = useRef(null)
  const packageCanvasRef = useRef(null)
  const packageFileRef = useRef(null)

  // Start package camera
  const startPackageCamera = async () => {
    setPackageScanning(true)
    setPackageScanError('')
    setPackageImage(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      packageStreamRef.current = stream
      if (packageVideoRef.current) { packageVideoRef.current.srcObject = stream; packageVideoRef.current.play() }
    } catch (e) {
      setPackageScanError('تعذر فتح الكاميرا: ' + e.message)
    }
  }

  // Stop package camera
  const stopPackageCamera = () => {
    setPackageScanning(false)
    if (packageStreamRef.current) {
      packageStreamRef.current.getTracks().forEach(t => t.stop())
      packageStreamRef.current = null
    }
  }

  // Capture frame and run OCR
  const captureAndOcr = async () => {
    const video = packageVideoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth; canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0)
    const url = canvas.toDataURL('image/jpeg', 0.92)
    setPackageImage(url)
    stopPackageCamera()
    await runOcrOnImage(url)
  }

  const openPackageScanner = (mode) => {
    setPackageScanMode(mode)
    setShowPackageScanner(true)
    setPackageScanError('')
    setPackageImage(null)
    setTimeout(() => startPackageCamera(), 300)
  }

  const closePackageScanner = () => {
    stopPackageCamera()
    setShowPackageScanner(false)
    setPackageScanning(false)
    setPackageImage(null)
    setPackageScanError('')
  }

  // Handle picking image from gallery
  const handlePackageFile = (file) => {
    if (!file) return
    stopPackageCamera()
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target.result
      setPackageImage(dataUrl)
      // Run OCR on the selected file
      runOcrOnImage(dataUrl)
    }
    reader.readAsDataURL(file)
  }

  // Run OCR on any image data URL
  const runOcrOnImage = async (imageUrl) => {
    setPackageOcrRunning(true)
    setPackageScanError('جاري استخراج النص من الصورة...')
    try {
      let rawText = ''
      // Backend OCR first
      try {
        const ocrRes = await axios.post('/ocr', { image: imageUrl })
        rawText = (ocrRes.data?.text || '').trim()
      } catch (e) {
        console.log('Backend OCR failed:', e.message)
      }
      // Tesseract.js fallback with ImageData
      if (!rawText) {
        try {
          const imgEl = new Image()
          await new Promise((resolve, reject) => { imgEl.onload = resolve; imgEl.onerror = reject; imgEl.src = imageUrl })
          const MAX = 1500
          let w = imgEl.naturalWidth, h = imgEl.naturalHeight
          if (w > MAX) { h = Math.round(h * MAX / w); w = MAX }
          if (h > MAX) { w = Math.round(w * MAX / h); h = MAX }
          const pc = document.createElement('canvas')
          pc.width = w; pc.height = h
          const pctx = pc.getContext('2d')
          pctx.drawImage(imgEl, 0, 0, w, h)
          // Grayscale + contrast on canvas pixels
          const imageData = pctx.getImageData(0, 0, w, h)
          const px = imageData.data
          let mi = 255, ma = 0
          for (let i = 0; i < px.length; i += 4) {
            const g = 0.299 * px[i] + 0.587 * px[i+1] + 0.114 * px[i+2]
            px[i] = px[i+1] = px[i+2] = g
            if (g < mi) mi = g; if (g > ma) ma = g
          }
          const rng = ma - mi
          if (rng > 15) {
            for (let i = 0; i < px.length; i += 4) {
              let v = ((px[i] - mi) / rng) * 255
              if (v < 20) v = 0; if (v > 235) v = 255
              px[i] = px[i+1] = px[i+2] = v
            }
          }
          pctx.putImageData(imageData, 0, 0)
          // Pass canvas directly to Tesseract (most reliable in v7)
          let ocrData
          try { ocrData = await Tesseract.recognize(pc, 'eng', { logger: () => {} }) } catch (_) {}
          if (!ocrData?.data?.text?.trim()) { try { ocrData = await Tesseract.recognize(pc, 'ara+eng', { logger: () => {} }) } catch (_) {} }
          rawText = ocrData?.data?.text?.trim() || ''
        } catch (e) { console.log('Tesseract.js failed:', e.message) }
      }

      if (!rawText) {
        setPackageScanError('لم يتم العثور على نص في الصورة')
        setPackageOcrRunning(false); return
      }

      // Process OCR result
      const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 2)
      const words = rawText.split(/[\s\n]+/).filter(w => w.length > 2)
      const candidatesSet = new Set()
      lines.sort((a, b) => b.length - a.length).forEach(l => candidatesSet.add(l))
      if (words.length >= 2) {
        candidatesSet.add(words.join(' '))
        for (let i = 0; i < Math.min(words.length, 5); i++) {
          for (let j = i + 1; j < Math.min(i + 3, words.length); j++) {
            candidatesSet.add(words.slice(i, j + 1).join(' '))
          }
        }
      }
      const candidates = [...candidatesSet]

      if (packageScanMode === 'search') {
        let found = null, bestText = ''
        for (const c of candidates) {
          if (found) break
          const t = c.replace(/[^a-zA-Z\u0600-\u06FF0-9\s\-]/g, '').trim()
          if (t.length < 3) continue
          bestText = t
          try {
            const res = await axios.get(`/products/by-barcode/${encodeURIComponent(t)}`)
            if (res.data) { found = res.data.product || res.data; break }
          } catch (_) {}
          try {
            const res = await axios.get(`/marketplace/listings?search=${encodeURIComponent(t)}&limit=3`)
            const list = res.data || []
            if (list.length > 0) { found = list[0]; break }
          } catch (_) {}
          try {
            const allP = products.filter(p =>
              p.name?.toLowerCase().includes(t.toLowerCase()) ||
              p.scientific_name?.toLowerCase().includes(t.toLowerCase())
            )
            if (allP.length > 0) { found = allP[0]; break }
          } catch (_) {}
        }
        if (found) {
          const pn = found.product?.name || found.name || found.scientific_name || bestText
          setInventorySearch(pn)
          closePackageScanner()
          return
        }
      } else if (packageScanMode === 'add') {
        const cleanText = candidates[0]?.replace(/[^a-zA-Z\u0600-\u06FF0-9\s\-]/g, '').trim() || words.join(' ') || ''
        const sciCandidates = candidates.filter(c => /[a-zA-Z]/.test(c) && c.length > 3)
        const nameCandidates = candidates.filter(c => /[\u0600-\u06FF]/.test(c) && c.length > 3)
        const bestName = nameCandidates[0] || cleanText
        const bestSci = sciCandidates[0] || cleanText
        setProductForm(prev => ({
          ...prev,
          name: prev.name || bestName,
          scientific_name: prev.scientific_name || bestSci,
        }))
        closePackageScanner()
        setPackageScanError('تم تعبئة الاسم تلقائياً. تأكد من صحته.')
        return
      }

      const displayText = words.join(' ') || lines[0] || rawText.slice(0, 100)
      setPackageScanError(`النص: "${displayText.slice(0, 100)}"`)
      if (packageScanMode === 'search') setInventorySearch(displayText.slice(0, 100))
      else setProductForm(prev => ({ ...prev, name: prev.name || displayText.slice(0, 100) }))
    } catch (e) {
      console.error('OCR error:', e)
      setPackageScanError('خطأ: ' + (e.message || ''))
    }
    setPackageOcrRunning(false)
  }

  const [auditRecords, setAuditRecords] = useState([])
  const [auditFilters, setAuditFilters] = useState({
    dateFrom: '',
    dateTo: '',
    status: '',
  })

  const fetchProducts = async () => {
    try {
      const res = await axios.get('/products')
      setProducts(res.data)
    } catch (err) {
      console.error(err)
      alert('حدث خطأ أثناء تحميل المنتجات')
    }
  }

  const fetchClients = async () => {
    try {
      const res = await axios.get('/clients')
      setClients(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const fetchInvoices = async () => {
    try {
      const res = await axios.get('/orders')
      setInvoices(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const fetchMarketplaceListings = async () => {
    try {
      const res = await axios.get('/marketplace/my-listings')
      setMarketplaceListings(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const fetchPreparers = async () => {
    try {
      const res = await axios.get('/preparers')
      setPreparers(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const handleBarcodeSearch = async () => {
    if (!barcodeQuery) {
      setScanMessage('أدخل باركود للبحث عنه.')
      return
    }
    setScanMessage('جاري البحث عن المنتج...')
    const result = await manualScan(barcodeQuery)
    const item = result?.product || result
    if (item) {
      setInventorySearch(item.name || item.barcode || '')
      setBarcodeQuery(item.barcode || barcodeQuery)
      setScanMessage(`تم العثور على المنتج: ${item.name || item.barcode}`)
    } else {
      setScanMessage('لم يتم العثور على منتج بهذا الباركود.')
    }
  }

  const startCameraScan = async () => {
    setShowBarcodeScanner(true)
    setBarcodeScanning(true)
    setBarcodeDetected('')
    if ('BarcodeDetector' in window) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }
        })
        scannerStreamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play()
        }
        const detector = new BarcodeDetector({ formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'] })
        scanIntervalRef.current = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return
          try {
            const barcodes = await detector.detect(videoRef.current)
            if (barcodes.length > 0) {
              const code = barcodes[0].rawValue
              setBarcodeDetected(code)
              stopCameraScan()
              setBarcodeQuery(code)
              handleBarcodeScanResult(code)
            }
          } catch (err) {
            console.error(err)
          }
        }, 500)
      } catch (err) {
        console.error(err)
        setBarcodeDetected('تعذر الوصول إلى الكاميرا.')
        setBarcodeScanning(false)
      }
    } else {
      setBarcodeDetected('المتصفح لا يدعم المسح التلقائي. استخدم سكانر USB أو أدخل الباركود يدوياً.')
      setBarcodeScanning(false)
    }
  }

  const stopCameraScan = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current)
      scanIntervalRef.current = null
    }
    if (scannerStreamRef.current) {
      scannerStreamRef.current.getTracks().forEach(t => t.stop())
      scannerStreamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setBarcodeScanning(false)
  }

  const handleBarcodeScanResult = (code) => {
    if (showAddProductModal) {
      setProductForm(prev => ({ ...prev, barcode: code }))
      setBarcodeDetected(code)
      closeScanner()
      return
    }
    setScanMessage('جاري البحث عن المنتج...')
    manualScan(code).then(result => {
      const item = result?.product || result
      if (item) {
        setInventorySearch(item.name || item.barcode || '')
        setBarcodeQuery(item.barcode || code)
        setScanMessage(`تم العثور على المنتج: ${item.name || item.barcode}`)
      } else {
        setScanMessage('لم يتم العثور على منتج بهذا الباركود.')
      }
    })
  }

  const closeScanner = () => {
    stopCameraScan()
    setShowBarcodeScanner(false)
    setBarcodeDetected('')
  }

  const handleAddPreparer = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await axios.post('/preparers', preparerForm)
      alert('تم إضافة المجهز بنجاح!')
      setShowAddPreparerModal(false)
      setPreparerForm({ name: '', phone: '' })
      await fetchPreparers()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة المجهز')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEditPreparer = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await axios.put(`/preparers/${showEditPreparerModal.id}`, preparerForm)
      alert('تم تعديل المجهز بنجاح!')
      setShowEditPreparerModal(null)
      setPreparerForm({ name: '', phone: '' })
      await fetchPreparers()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء تعديل المجهز')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeletePreparer = async (id) => {
    if (confirm('هل أنت متأكد من حذف هذا المجهز؟')) {
      try {
        await axios.delete(`/preparers/${id}`)
        alert('تم حذف المجهز بنجاح!')
        await fetchPreparers()
      } catch (err) {
        console.error(err)
        alert(err.response?.data?.message || 'حدث خطأ أثناء حذف المجهز')
      }
    }
  }

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      await Promise.all([fetchProducts(), fetchClients(), fetchInvoices(), fetchMarketplaceListings(), fetchPreparers()])
      setAuditRecords([
        { id: 1, productName: 'باراسيتامول 500 مجم', systemQty: 100, countedQty: 100, status: 'مطابق', date: '2024-01-15', user: 'أحمد' },
        { id: 2, productName: 'أموكسيسيلين 250 مجم', systemQty: 50, countedQty: 49, status: 'ناقص', date: '2024-01-14', user: 'محمد' },
      ])
      setLoading(false)
    }
    loadData()
    return () => {
      if (scannerStreamRef.current) {
        scannerStreamRef.current.getTracks().forEach(t => t.stop())
      }
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current)
      }
    }
  }, [])

  const handleAddProduct = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const formData = new FormData()
      Object.keys(productForm).forEach(key => {
        if (productForm[key] !== '' && productForm[key] !== null) {
          if (['price', 'quantity', 'bonus_quantity', 'bonus_threshold'].includes(key)) {
            formData.append(key, key === 'price' ? parseFloat(productForm[key]) : parseInt(productForm[key]))
          } else {
            formData.append(key, productForm[key])
          }
        }
      })
      if (productImage) {
        formData.append('image', productImage)
      }
      await axios.post('/products', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      alert('تم إضافة المنتج بنجاح!')
      setShowAddProductModal(false)
      setProductForm({
        name: '',
        scientific_name: '',
        price: '',
        quantity: '',
        expiry_date: '',
        bonus_quantity: '',
        bonus_threshold: '',
        barcode: '',
        image_path: '',
      })
      setProductImage(null)
      await fetchProducts()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة المنتج')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEditProduct = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const formData = new FormData()
      Object.keys(productForm).forEach(key => {
        if (productForm[key] !== '' && productForm[key] !== null) {
          if (['price', 'quantity', 'bonus_quantity', 'bonus_threshold'].includes(key)) {
            formData.append(key, key === 'price' ? parseFloat(productForm[key]) : parseInt(productForm[key]))
          } else {
            formData.append(key, productForm[key])
          }
        }
      })
      if (productImage) {
        formData.append('image', productImage)
      }
      await axios.put(`/products/${showEditProductModal.id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      alert('تم تعديل المنتج بنجاح!')
      setShowEditProductModal(null)
      setProductForm({
        name: '',
        scientific_name: '',
        price: '',
        quantity: '',
        expiry_date: '',
        bonus_quantity: '',
        bonus_threshold: '',
        barcode: '',
        image_path: '',
      })
      setProductImage(null)
      await fetchProducts()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء تعديل المنتج')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteProduct = async (productId) => {
    if (confirm('هل أنت متأكد من حذف المنتج؟')) {
      try {
        await axios.delete(`/products/${productId}`)
        alert('تم حذف المنتج بنجاح!')
        await fetchProducts()
      } catch (err) {
        console.error(err)
        alert(err.response?.data?.message || 'حدث خطأ أثناء حذف المنتج')
      }
    }
  }

  const handleAddClient = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await axios.post('/clients', {
        ...clientForm,
        credit_limit: parseFloat(clientForm.credit_limit),
        current_debt: parseFloat(clientForm.current_debt),
      })
      alert('تم إضافة العميل بنجاح!')
      setShowAddClientModal(false)
      setClientForm({
        name: '',
        email: '',
        phone: '',
        credit_limit: '10000',
        current_debt: '0',
        tier: 'Normal',
        notes: '',
      })
      await fetchClients()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة العميل')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateInvoice = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const orderData = {
        items: invoiceForm.items.filter(item => item.product_id && item.qty > 0).map(item => ({
          product_id: item.product_id,
          quantity: item.qty
        })),
        customer_name: invoiceForm.customerName || null,
        customer_phone: invoiceForm.customerPhone || null,
        customer_location: invoiceForm.customerLocation || null,
        preparer_id: invoiceForm.preparer_id || null
      }
      if (orderData.items.length === 0) {
        alert('يرجى إضافة منتجات للفاتورة')
        return
      }
      const res = await axios.post('/orders', orderData)
      alert('تم إنشاء الفاتورة بنجاح!')
      setShowInvoiceModal(false)
      setInvoiceForm({
    customerName: '',
    customerPhone: '',
    customerLocation: '',
        preparer_id: '',
        items: [{ product_id: '', name: '', qty: 1, price: 0 }]
      })
      await Promise.all([fetchProducts(), fetchInvoices()])
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء إنشاء الفاتورة')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddInvoiceItem = () => {
    setInvoiceForm({
      ...invoiceForm,
      items: [...invoiceForm.items, { product_id: '', name: '', qty: 1, price: 0 }]
    })
  }

  const handleRemoveInvoiceItem = (index) => {
    setInvoiceForm({
      ...invoiceForm,
      items: invoiceForm.items.filter((_, i) => i !== index)
    })
  }

  const handleInvoiceItemChange = (index, field, value) => {
    const newItems = [...invoiceForm.items]
    if (field === 'product_id') {
      const selectedProduct = products.find(p => p.id === parseInt(value))
      if (selectedProduct) {
        newItems[index] = {
          ...newItems[index],
          product_id: value,
          name: selectedProduct.name,
          price: parseFloat(selectedProduct.price)
        }
      } else {
        newItems[index] = { ...newItems[index], product_id: value }
      }
    } else {
      newItems[index] = { ...newItems[index], [field]: value }
    }
    setInvoiceForm({ ...invoiceForm, items: newItems })
  }

  const getExpiryStatus = (expiryDate) => {
    if (!expiryDate) return { status: 'good', color: 'bg-green-100 text-green-700', label: 'جيد' }
    const now = new Date()
    const expiry = new Date(expiryDate)
    const diffTime = expiry - now
    const diffMonths = diffTime / (1000 * 60 * 60 * 24 * 30)
    if (diffMonths <= 0) {
      return { status: 'expired', color: 'bg-red-200 text-red-800', label: 'منتهي' }
    } else if (diffMonths <= 3) {
      return { status: 'critical', color: 'bg-orange-100 text-orange-800', label: 'حرج' }
    } else if (diffMonths <= 6) {
      return { status: 'warning', color: 'bg-yellow-100 text-yellow-800', label: 'تحذير' }
    } else {
      return { status: 'good', color: 'bg-green-100 text-green-700', label: 'جيد' }
    }
  }

  const printBarcode = (product) => {
    const barcodeNumber = product.barcode || `P${product.id || '00000'}`
    const price = fmtIQD(product.price)
    const win = window.open('', '_blank', 'width=500,height=300')

    const digits = barcodeNumber.replace(/\s/g, '').split('')
    const barData = []
    for (let i = 0; i < Math.min(digits.length, 28); i++) {
      const w = 1 + (parseInt(digits[i], 36) % 3)
      barData.push({ w, c: i % 2 === 0 })
    }

    const html = `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>باركود - ${product.name}</title><style>
      @page { size: 52mm 28mm; margin: 1mm; }
      @media print{body{margin:0;padding:0}}
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:Arial,sans-serif;width:50mm;height:26mm;display:flex;flex-direction:column;padding:1mm 1.5mm;direction:rtl}
      .top{display:flex;justify-content:space-between;align-items:center;font-size:5.5pt;line-height:1.2}
      .store{font-size:5pt;color:#777}
      .pname{font-weight:700;color:#000;max-width:55%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      .pprice{font-weight:700;color:#c0392b;font-size:7pt}
      .bars{display:flex;align-items:flex-end;justify-content:center;height:14mm;margin-top:1px}
      .bc{text-align:center;font-size:4.5pt;color:#555;font-family:'Courier New',monospace;letter-spacing:.3px;margin-top:0.5mm}
    </style></head><body>
      <div class="top"><span class="store">🩺 Smart Pharmacy</span><span class="pname">${product.name}</span><span class="pprice">${price}</span></div>
      <div class="bars"><canvas id="c" width="${barData.length * 3}" height="100%"></canvas></div>
      <div class="bc">${barcodeNumber}</div>
      <script>
        (function(){var c=document.getElementById('c'),ctx=c.getContext('2d');c.height=55;c.width=${barData.length * 3};
        ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);var x=0;
        ${JSON.stringify(barData)}.forEach(function(b){ctx.fillStyle=b.c?'#000':'#fff';ctx.fillRect(x,0,b.w,55);x+=b.w});
        // start/stop guard bars
        ctx.fillStyle='#000';ctx.fillRect(0,0,1,55);ctx.fillRect(3,0,1,55);
        ctx.fillRect(c.width-4,0,1,55);ctx.fillRect(c.width-1,0,1,55);
        })();window.print();setTimeout(function(){window.close()},500);
      <\/script>
    </body></html>`

    win.document.write(html)
    win.document.close()
  }

  const exportToCSV = (data, filename) => {
    const csvContent = "data:text/csv;charset=utf-8," + data.map(e => Object.values(e).join(",")).join("\n")
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement("a")
    link.setAttribute("href", encodedUri)
    link.setAttribute("download", filename)
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const handleImageUpload = async (file) => {
    if (!file.type.startsWith('image/')) return
    setOcrLoading(true)
    setOcrResult(null)
    try {
      const formData = new FormData()
      formData.append('image', file)
      const response = await axios.post('/image-order/upload', formData)
      setOcrResult(response.data)
      const firstProduct = response.data.products?.[0]
      if (firstProduct) {
        setProductForm({
          name: firstProduct.name || '',
          scientific_name: firstProduct.scientific_name || firstProduct.name || '',
          price: firstProduct.price || '',
          quantity: firstProduct.quantity || '',
          expiry_date: firstProduct.expiry_date || '',
          bonus_quantity: firstProduct.bonus_quantity || '',
          bonus_threshold: firstProduct.bonus_threshold || '',
          barcode: firstProduct.barcode || '',
          image_path: firstProduct.image_path || '',
        })
        setShowAddProductModal(true)
      } else {
        alert(`تمت قراءة الصورة بمحرك: ${response.data.engine || 'غير معروف'}\nالنص المستخرج:\n${response.data.extracted_text || 'لم يتم استخراج نص واضح'}\n\nلا توجد منتجات مطابقة داخل المخزن.`)
      }
    } catch (err) {
      alert(err.response?.data?.message || 'تعذر قراءة الصورة.')
    } finally {
      setOcrLoading(false)
    }
  }

  const filteredProducts = products.filter((product) => {
    const text = `${product.name} ${product.scientific_name || ''} ${product.barcode || ''}`.toLowerCase()
    return text.includes(inventorySearch.toLowerCase())
  })

  const inventoryStatus = (p) => {
    const expiry = getExpiryStatus(p.expiry_date).status
    const qty = Number(p.quantity) || 0
    if (expiry === 'expired') return 'expired'
    if (expiry === 'critical') return 'expiring'
    if (expiry === 'warning') return 'expiring'
    if (qty === 0) return 'low'
    if (qty < 10) return 'low'
    if (qty < 25) return 'available'
    return 'available'
  }
  const filteredByTab = inventoryFilter === 'all'
    ? filteredProducts
    : filteredProducts.filter(p => inventoryStatus(p) === inventoryFilter)
  const activeCount = products.filter(p => inventoryStatus(p) === 'available').length
  const expiringCount = products.filter(p => inventoryStatus(p) === 'expiring').length
  const expiredCount = products.filter(p => inventoryStatus(p) === 'expired').length
  const lowStockCount = products.filter(p => inventoryStatus(p) === 'low').length

  const saveCustomStore = () => {
    alert('تم حفظ المتجر المخصص بنجاح!')
  }

  const handleAddListing = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await axios.post('/marketplace', {
        ...listingForm,
        marketplace_price: parseFloat(listingForm.marketplace_price),
        discount_percent: parseFloat(listingForm.discount_percent) || 0,
        quantity_for_sale: parseInt(listingForm.quantity_for_sale),
        bonus_quantity: parseInt(listingForm.bonus_quantity) || 0,
      })
      alert('تم إضافة المنتج إلى المتجر بنجاح!')
      setShowAddListingModal(false)
      setListingForm({
        product_id: '',
        marketplace_price: '',
        discount_percent: '',
        quantity_for_sale: '',
        bonus_quantity: '',
        description: '',
      })
      await fetchMarketplaceListings()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة المنتج إلى المتجر')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteListing = async (listingId) => {
    if (confirm('هل أنت متأكد من إزالة المنتج من المتجر؟')) {
      try {
        await axios.delete(`/marketplace/${listingId}`)
        alert('تم إزالة المنتج من المتجر بنجاح!')
        await fetchMarketplaceListings()
      } catch (err) {
        console.error(err)
        alert(err.response?.data?.message || 'حدث خطأ أثناء إزالة المنتج من المتجر')
      }
    }
  }

  const startNewAudit = () => {
    alert('تم بدء عملية جرد جديدة!')
  }

  const openEditProductModal = (product) => {
    setProductForm({
      name: product.name,
      scientific_name: product.scientific_name,
      price: product.price,
      quantity: product.quantity,
      expiry_date: product.expiry_date,
      bonus_quantity: product.bonus_quantity,
      bonus_threshold: product.bonus_threshold,
      barcode: product.barcode || '',
      image_path: product.image_path || '',
    })
    setShowEditProductModal(product)
  }

  const calculateInvoiceTotal = () => {
    return invoiceForm.items.reduce((sum, item) => sum + (item.price * item.qty), 0)
  }
  const calculateInvoiceTotalIQD = () => {
    return (calculateInvoiceTotal() * (usdRate || 1)).toFixed(0)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-2">
            {{ inventory: 'المخزون', 'my-store': 'متجري', audit: 'الجرد', preparers: 'المجهزون' }[activeTab] || 'المخزون'}
          </h1>
          <p className="text-gray-500">{activeTab === 'inventory' ? 'إدارة الأصناف والكميات والصلاحية' : activeTab === 'my-store' ? 'إدارة المنتجات المعروضة للبيع في متجرك' : activeTab === 'audit' ? 'مراجعة الكميات الفعلية ومطابقتها مع النظام' : 'إدارة الجهات المجهزة وبيانات التواصل'}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => window.print()}
            className="btn btn-outline btn-md"
          >
            طباعة
          </button>
        </div>
      </div>

      {/* Inventory Tab */}
      {activeTab === 'inventory' && (
        <div className="space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-4">
            <button
              onClick={() => setInventoryFilter('all')}
              className={`card-pad text-right transition-all ${inventoryFilter === 'all' ? 'ring-2 ring-accent-500/60 border-accent-400' : ''}`}
            >
              <p className="text-sm font-semibold text-gray-500 mb-1">إجمالي الأصناف</p>
              <p className="text-2xl md:text-3xl font-black text-gray-900">{products.length}</p>
            </button>
            <button
              onClick={() => setInventoryFilter('available')}
              className={`card-pad text-right transition-all ${inventoryFilter === 'available' ? 'ring-2 ring-accent-500/60 border-accent-400' : ''}`}
            >
              <p className="text-sm font-semibold text-gray-500 mb-1">متوفر</p>
              <p className="text-2xl md:text-3xl font-black text-success-600">{activeCount}</p>
            </button>
            <button
              onClick={() => setInventoryFilter('expiring')}
              className={`card-pad text-right transition-all ${inventoryFilter === 'expiring' ? 'ring-2 ring-accent-500/60 border-accent-400' : ''}`}
            >
              <p className="text-sm font-semibold text-gray-500 mb-1">ينتهي قريباً</p>
              <p className="text-2xl md:text-3xl font-black text-amber-500">{expiringCount}</p>
            </button>
            <button
              onClick={() => setInventoryFilter('expired')}
              className={`card-pad text-right transition-all ${inventoryFilter === 'expired' ? 'ring-2 ring-accent-500/60 border-accent-400' : ''}`}
            >
              <p className="text-sm font-semibold text-gray-500 mb-1">منتهي</p>
              <p className="text-2xl md:text-3xl font-black text-red-500">{expiredCount}</p>
            </button>
            <button
              onClick={() => setInventoryFilter('low')}
              className={`card-pad text-right transition-all ${inventoryFilter === 'low' ? 'ring-2 ring-accent-500/60 border-accent-400' : ''}`}
            >
              <p className="text-sm font-semibold text-gray-500 mb-1">مخزون منخفض</p>
              <p className="text-2xl md:text-3xl font-black text-amber-500">{lowStockCount}</p>
            </button>
          </div>

          {/* Bulk actions */}
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <div className="flex gap-2">
              <button
                onClick={() => exportToCSV(products, 'products.csv')}
                className="btn btn-outline btn-md"
              >
                تصدير
              </button>
              <button
                onClick={() => setShowAddProductModal(true)}
                className="btn btn-primary btn-md"
              >
                إضافة منتج
              </button>
              <button
                type="button"
                onClick={startCameraScan}
                className="btn btn-success btn-md"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                مسح باركود
              </button>
              <button
                type="button"
                onClick={() => openPackageScanner('search')}
                className="btn btn-outline btn-md"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                تصوير علبة
              </button>
            </div>
          </div>

          {/* Search + barcode + filters */}
          <div className="card-pad space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="relative flex-1">
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder="بحث باسم المنتج أو الاسم العلمي أو الباركود..."
                  value={inventorySearch}
                  onChange={(e) => setInventorySearch(e.target.value)}
                  className="input pl-9 pr-10"
                />
                {inventorySearch && (
                  <button
                    type="button"
                    onClick={() => setInventorySearch('')}
                    className="absolute left-2 top-1/2 -translate-y-1/2 btn-ghost btn-sm"
                  >
                    مسح
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={barcodeQuery}
                  onChange={(e) => setBarcodeQuery(e.target.value)}
                  placeholder="أدخل باركود يدوياً..."
                  className="input sm:w-56"
                />
                <button
                  type="button"
                  onClick={handleBarcodeSearch}
                  className="btn btn-primary btn-md"
                >
                  بحث باركود
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBarcodeQuery('')
                    setScanMessage('')
                    setInventorySearch('')
                  }}
                  className="btn btn-outline btn-md"
                >
                  مسح
                </button>
              </div>
            </div>

            {(scanning || scanMessage) && (
              <div className="text-sm text-gray-700 flex items-center gap-2">
                {scanning && <span className="w-4 h-4 border-2 border-accent-500 border-t-transparent rounded-full animate-spin inline-block"></span>}
                {scanning ? 'جاري المسح...' : scanMessage}
              </div>
            )}

            {/* Status filter chips */}
            <div className="flex flex-wrap gap-2 pt-1">
              {[
                { id: 'all', label: 'الكل' },
                { id: 'available', label: 'متوفر' },
                { id: 'expiring', label: 'ينتهي قريباً' },
                { id: 'expired', label: 'منتهي' },
                { id: 'low', label: 'مخزون منخفض' },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setInventoryFilter(f.id)}
                  className={`badge cursor-pointer transition-all ${
                    inventoryFilter === f.id ? 'badge-info ring-1 ring-accent-400' : 'badge-neutral hover:bg-gray-200 dark:hover:bg-gray-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Smart OCR Upload */}
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              if (e.dataTransfer.files[0]) handleImageUpload(e.dataTransfer.files[0])
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`bg-white dark:bg-gray-800 border-2 border-dashed rounded-2xl p-8 md:p-10 text-center cursor-pointer transition-all ${
              isDragging ? 'border-accent-500 bg-accent-50 dark:bg-accent-900/20' : 'border-gray-300 dark:border-gray-600 hover:border-accent-400 hover:bg-accent-50/40 dark:hover:bg-accent-900/10'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files[0] && handleImageUpload(e.target.files[0])}
            />
            {ocrLoading ? (
              <div className="flex flex-col items-center gap-4">
                <div className="w-14 h-14 border-4 border-accent-600 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-lg font-semibold text-gray-700 dark:text-gray-200">جارٍ معالجة الصورة وتعرف المنتجات...</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-accent-600 flex items-center justify-center shadow-soft">
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900 dark:text-white mb-1">إضافة أدوية عبر تصوير الفاتورة</h3>
                  <p className="text-gray-500">اسحب وأفلت صورة الفاتورة هنا أو اضغط للاختيار من الملفات</p>
                </div>
              </div>
            )}
          </div>

          {/* Products Table */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">المنتجات في المخزن</h3>
              <div className="flex items-center gap-3">
                {inventoryFilter !== 'all' && (
                  <span className="text-sm font-semibold text-accent-600">
                    الفلتر النشط: {inventoryFilter === 'available' ? 'متوفر' : inventoryFilter === 'expiring' ? 'ينتهي قريباً' : inventoryFilter === 'expired' ? 'منتهي' : 'مخزون منخفض'}
                  </span>
                )}
                <span className="text-sm font-semibold text-gray-500">{filteredByTab.length} منتج</span>
              </div>
            </div>
            {loading ? (
              <div className="flex items-center justify-center py-20 gap-3">
                <div className="w-12 h-12 border-4 border-accent-600 border-t-transparent rounded-full animate-spin"></div>
                <span className="text-gray-500 font-semibold">جارٍ تحميل البيانات...</span>
              </div>
            ) : filteredByTab.length === 0 ? (
              <div className="py-16 text-center">
                <div className="text-lg font-semibold text-gray-600 dark:text-gray-300 mb-1">لا توجد منتجات مطابقة</div>
                <p className="text-gray-400 text-sm">جرّب تغيير البحث أو الفلتر</p>
              </div>
            ) : (
              <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-900/60">
                    <tr>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">#</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">المنتج</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">الكمية</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">تاريخ الانتهاء</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">الحالة</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">السعر</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">البونص</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredByTab.map((product, idx) => {
                      const expiryInfo = getExpiryStatus(product.expiry_date)
                      const qty = Number(product.quantity) || 0
                      const qtyTone = qty === 0 ? 'badge-danger' : qty < 10 ? 'badge-warning' : qty < 25 ? 'badge-neutral' : 'badge-success'
                      return (
                      <tr key={product.id} className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition-colors">
                        <td className="px-4 py-3 text-gray-400 text-xs font-semibold">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {product.image_url ? (
                              <img src={product.image_url} alt={product.name} className="w-10 h-10 rounded-lg object-cover border border-gray-200 dark:border-gray-600 shrink-0" />
                            ) : product.image_path ? (
                              <img src={product.image_path} alt={product.name} className="w-10 h-10 rounded-lg object-cover border border-gray-200 dark:border-gray-600 shrink-0" />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-accent-50 dark:bg-accent-900/30 flex items-center justify-center text-accent-500 shrink-0 font-bold">د</div>
                            )}
                            <div>
                              <div className="font-bold text-gray-900 dark:text-white">{product.name}</div>
                              {product.scientific_name && (
                                <div className="text-xs text-gray-400">{product.scientific_name}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`badge ${qtyTone}`}>{qty}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-gray-700 dark:text-gray-300">{product.expiry_date || '—'}</span>
                        </td>
                        <td className="px-4 py-3">
                          {(() => {
                            const eco = expiryInfo.status === 'expired' ? 'badge-danger'
                              : expiryInfo.status === 'critical' ? 'badge-warning'
                              : expiryInfo.status === 'warning' ? 'badge-warning'
                              : 'badge-success'
                            return <span className={`badge ${eco}`}>{expiryInfo.label}</span>
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-gray-900 dark:text-white">{fmtIQD(product.price)}</div>
                          <div className="text-xs text-gray-400">IQD {(parseFloat(product.price) * (usdRate || 1)).toFixed(0)}</div>
                        </td>
                        <td className="px-4 py-3">
                          {product.bonus_threshold > 0 ? (
                            <span className="text-success-700 dark:text-success-300 font-semibold text-xs">
                              شراء {product.bonus_threshold} → هدية {product.bonus_quantity}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2 flex-wrap">
                            <button
                              onClick={() => openEditProductModal(product)}
                              className="btn btn-outline btn-sm"
                            >
                              تعديل
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(product.id)}
                              className="btn btn-outline btn-sm text-red-600 border-red-200 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-900/20"
                            >
                              حذف
                            </button>
                            <button
                              onClick={() => printBarcode(product)}
                              className="btn btn-outline btn-sm"
                            >
                              طباعة باركود
                            </button>
                          </div>
                        </td>
                      </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden p-3 space-y-3">
                {filteredByTab.map((product) => {
                  const expiryInfo = getExpiryStatus(product.expiry_date)
                  const qty = Number(product.quantity) || 0
                  const qtyTone = qty === 0 ? 'badge-danger' : qty < 10 ? 'badge-warning' : qty < 25 ? 'badge-neutral' : 'badge-success'
                  const expiryTone = expiryInfo.status === 'expired' ? 'badge-danger' : ['critical', 'warning'].includes(expiryInfo.status) ? 'badge-warning' : 'badge-success'
                  return (
                    <article key={product.id} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3.5 space-y-3 shadow-sm">
                      <div className="flex items-start gap-3 min-w-0">
                        {product.image_url || product.image_path ? (
                          <img src={product.image_url || product.image_path} alt="" className="w-12 h-12 rounded-lg object-cover border border-gray-200 dark:border-gray-600 shrink-0" />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-accent-50 dark:bg-accent-900/30 text-accent-600 dark:text-accent-300 flex items-center justify-center font-bold shrink-0">د</div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-gray-900 dark:text-white text-sm leading-6 break-words">{product.name || 'بدون اسم'}</h4>
                          {product.scientific_name && <p className="text-xs text-gray-500 dark:text-gray-400 leading-5 break-words">{product.scientific_name}</p>}
                          {product.barcode && <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500 font-mono break-all" dir="ltr">{product.barcode}</p>}
                        </div>
                        <span className={`badge ${qtyTone} shrink-0`}>{qty} قطعة</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-gray-50 dark:bg-gray-900/60 p-3 text-xs">
                        <div><p className="text-gray-500 dark:text-gray-400 mb-1">سعر البيع</p><p className="font-bold text-gray-900 dark:text-gray-100">{fmtIQD(product.price)}</p></div>
                        <div><p className="text-gray-500 dark:text-gray-400 mb-1">الصلاحية</p><p className="font-semibold text-gray-800 dark:text-gray-200 break-words">{product.expiry_date || 'غير محددة'}</p></div>
                        <div><p className="text-gray-500 dark:text-gray-400 mb-1">حالة الصلاحية</p><span className={`badge ${expiryTone}`}>{expiryInfo.label}</span></div>
                        <div><p className="text-gray-500 dark:text-gray-400 mb-1">البونص</p><p className="font-semibold text-gray-800 dark:text-gray-200">{product.bonus_threshold > 0 ? `${product.bonus_threshold} شراء ← ${product.bonus_quantity} هدية` : '—'}</p></div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <button onClick={() => openEditProductModal(product)} className="btn btn-outline btn-sm !px-2">تعديل</button>
                        <button onClick={() => handleDeleteProduct(product.id)} className="btn btn-outline btn-sm !px-2 text-red-600 border-red-200 dark:border-red-900 dark:text-red-300">حذف</button>
                        <button onClick={() => printBarcode(product)} className="btn btn-outline btn-sm !px-2">الباركود</button>
                      </div>
                    </article>
                  )
                })}
              </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* My Store Tab */}
      {activeTab === 'my-store' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">منتجاتك في المتجر</h2>
            <div className="flex gap-2">
              <button onClick={() => exportToCSV(marketplaceListings, 'my-store-products.csv')} className="btn btn-outline btn-md">تصدير</button>
              <button onClick={() => setShowAddListingModal(true)} className="btn btn-primary btn-md">إضافة منتج</button>
            </div>
          </div>

          {marketplaceListings.length === 0 ? (
            <div className="card-pad p-12 text-center">
              <div className="text-gray-400 mb-4 text-lg">لا توجد منتجات في المتجر بعد</div>
              <button onClick={() => setShowAddListingModal(true)} className="btn btn-primary btn-lg">أضف أول منتج</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {marketplaceListings.map(listing => (
                <div key={listing.id} className="card overflow-hidden hover:shadow-elevated transition-shadow">
                  <div className="h-32 bg-gradient-to-br from-accent-50 to-brand-50 dark:from-accent-900/20 dark:to-brand-900/20 flex items-center justify-center">
                    <div className="w-16 h-16 rounded-xl bg-success-100 dark:bg-success-900/30 flex items-center justify-center">
                      <svg className="w-8 h-8 text-success-600 dark:text-success-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                      </svg>
                    </div>
                  </div>
                  <div className="p-5">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1 line-clamp-1">{listing.product?.name}</h3>
                    <p className="text-sm text-gray-500 mb-2">{listing.product?.scientific_name}</p>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        {listing.discount_percent > 0 ? (
                          <>
                            <span className="text-lg font-black text-red-600 dark:text-red-300">
                              {fmtIQD(parseFloat(listing.marketplace_price) * (1 - listing.discount_percent / 100))}
                            </span>
                            <span className="text-sm text-gray-400 line-through">{fmtIQD(listing.marketplace_price)}</span>
                            <span className="badge-danger">-{listing.discount_percent}%</span>
                          </>
                        ) : (
                          <span className="text-2xl font-black text-gray-900 dark:text-white">{fmtIQD(listing.marketplace_price)}</span>
                        )}
                      </div>
                      <span className="text-sm text-gray-500">{listing.quantity_for_sale} متبقي</span>
                    </div>
                    {listing.bonus_quantity > 0 && (
                      <div className="mb-4 text-sm text-success-700 dark:text-success-300 font-semibold">
                        هدية: {listing.bonus_quantity}
                      </div>
                    )}
                    {listing.description && (
                      <div className="mb-4 text-sm text-gray-600 dark:text-gray-300">
                        {listing.description}
                      </div>
                    )}
                    <button onClick={() => handleDeleteListing(listing.id)} className="btn btn-outline btn-md w-full text-red-600 border-red-200 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-900/20">
                      إزالة
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sales Tab */}
      {activeTab === 'sales' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">تقارير المبيعات</h2>
            <div className="flex gap-2">
              <button
                onClick={() => exportToCSV(invoices, 'sales.csv')}
                className="btn btn-outline btn-md"
              >
                تصدير
              </button>
              <button
                onClick={() => setShowInvoiceModal(true)}
                className="btn btn-primary btn-md"
              >
                إنشاء فاتورة
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>رقم الفاتورة</th>
                  <th>اسم المشتري</th>
                  <th>المبلغ</th>
                  <th>المجهز</th>
                  <th>التاريخ</th>
                  <th>الحالة</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {Array.isArray(invoices) && invoices.map((invoice, idx) => (
                  <tr key={invoice.id}>
                    <td>{idx + 1}</td>
                    <td className="font-bold text-gray-900 dark:text-white">#{invoice.id}</td>
                    <td>{invoice.customer_name || '—'}</td>
                    <td className="font-black text-accent-700 dark:text-accent-300">{fmtIQD(invoice.total_amount || invoice.total || 0)}</td>
                    <td>{invoice.preparer?.name || '—'}</td>
                    <td>{invoice.created_at || invoice.date}</td>
                    <td>
                      <span className={`badge ${invoice.status === 'مكتملة' || invoice.status === 'delivered' ? 'badge-success' : 'badge-warning'}`}>{invoice.status}</span>
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm">عرض</button>
                    </td>
                  </tr>
                ))}
                {(!Array.isArray(invoices) || invoices.length === 0) && (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-gray-500">لا توجد فواتير بعد</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Debt Tab */}
      {activeTab === 'debt' && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">الديون والعملاء</h2>
            <div className="flex gap-2">
              <button
                onClick={() => exportToCSV(clients, 'clients.csv')}
                className="btn btn-outline btn-md"
              >
                تصدير
              </button>
              <button
                onClick={() => setShowAddClientModal(true)}
                className="btn btn-primary btn-md"
              >
                إضافة عميل
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="card-pad">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">عدد العملاء</h3>
              <p className="text-3xl font-black text-gray-900 dark:text-white">{clients.length}</p>
            </div>
            <div className="card-pad">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">إجمالي الديون</h3>
              <p className="text-3xl font-black text-red-600">
                {fmtIQD(clients.reduce((sum, c) => sum + (parseFloat(c.current_debt || c.balance_due || 0)), 0))}
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>العميل</th>
                  <th>الهاتف</th>
                  <th>حد الائتمان</th>
                  <th>المديونية الحالية</th>
                  <th>المستوى</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client, idx) => (
                  <tr key={client.id}>
                    <td>{idx + 1}</td>
                    <td className="font-bold text-gray-900 dark:text-white">{client.name}</td>
                    <td>{client.phone || '—'}</td>
                    <td>{fmtIQD(client.credit_limit || 0)}</td>
                    <td className="font-black text-red-600">{fmtIQD(client.current_debt || client.balance_due || 0)}</td>
                    <td>
                      <span className={`badge ${
                        client.tier === 'VIP' ? 'badge-danger' :
                        client.tier === 'Gold' ? 'badge-warning' :
                        client.tier === 'Silver' ? 'badge-neutral' : 'badge-success'
                      }`}>{client.tier || 'Normal'}</span>
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm">تعديل</button>
                    </td>
                  </tr>
                ))}
                {clients.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-gray-500">لا يوجد عملاء بعد</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit Tab */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">الجرد والمراجعة</h2>
            <div className="flex gap-2">
              <button
                onClick={() => exportToCSV(auditRecords, 'audit.csv')}
                className="btn btn-outline btn-md"
              >
                تصدير
              </button>
              <button
                onClick={startNewAudit}
                className="btn btn-primary btn-md"
              >
                بدء جرد جديد
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>المنتج</th>
                  <th>الكمية في النظام</th>
                  <th>الكمية الفعلية</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {auditRecords.map((record, idx) => (
                  <tr key={record.id}>
                    <td>{idx + 1}</td>
                    <td className="font-bold text-gray-900 dark:text-white">{record.productName}</td>
                    <td>{record.systemQty}</td>
                    <td>{record.countedQty}</td>
                    <td>
                      <span className={`badge ${record.status === 'مطابق' ? 'badge-success' : 'badge-danger'}`}>{record.status}</span>
                    </td>
                    <td>{record.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Discounts Tab */}
      {activeTab === 'discounts' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">الخصومات والعروض</h2>
            <button className="btn btn-primary btn-md">إضافة خصم</button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {discounts.map((discount, idx) => (
              <div key={discount.id} className="card-pad hover:shadow-elevated transition-shadow">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">{discount.productName}</h3>
                <div className="text-2xl font-black text-red-600 mt-2">-{discount.percentage}%</div>
                <div className="text-sm text-gray-500 mt-1">صالح حتى: {discount.validUntil}</div>
                <button className="mt-4 btn btn-outline btn-md w-full">تعديل</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Preparers Tab */}
      {activeTab === 'preparers' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">المجهزون</h2>
            <button
              onClick={() => setShowAddPreparerModal(true)}
              className="btn btn-primary btn-md"
            >
              إضافة مجهز
            </button>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>الاسم</th>
                  <th>الهاتف</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {preparers.map((preparer, idx) => (
                  <tr key={preparer.id}>
                    <td>{idx + 1}</td>
                    <td className="font-bold text-gray-900 dark:text-white">{preparer.name}</td>
                    <td>{preparer.phone || '—'}</td>
                    <td className="flex gap-2">
                      <button
                        onClick={() => {
                          setPreparerForm({ name: preparer.name, phone: preparer.phone })
                          setShowEditPreparerModal(preparer)
                        }}
                        className="btn btn-outline btn-sm"
                      >
                        تعديل
                      </button>
                      <button
                        onClick={() => handleDeletePreparer(preparer.id)}
                        className="btn btn-outline btn-sm text-red-600 border-red-200 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-900/20"
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
                {preparers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-gray-500">لا توجد مجهزين بعد</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      {showBarcodeScanner && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={closeScanner}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">مسح الباركود</h3>
              <button onClick={closeScanner} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="relative bg-black rounded-xl overflow-hidden" style={{ minHeight: '300px' }}>
                <video
                  ref={videoRef}
                  className="w-full h-full object-cover"
                  playsInline
                  muted
                />
                {barcodeScanning && !barcodeDetected && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-16 h-16 border-4 border-accent-500 border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
                {!barcodeScanning && !barcodeDetected && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <p className="text-white text-lg font-semibold">اضغط "بدء المسح" لفتح الكاميرا</p>
                  </div>
                )}
              </div>
              {barcodeDetected && (
                <div className="bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 rounded-xl p-4">
                  <p className="text-success-700 dark:text-success-300 font-bold">{barcodeDetected.startsWith('المتصفح') || barcodeDetected.startsWith('تعذر') ? barcodeDetected : `تم التعرف على الباركود: ${barcodeDetected}`}</p>
                </div>
              )}
              <div className="flex gap-3">
                {!barcodeScanning ? (
                  <button
                    onClick={startCameraScan}
                    className="btn btn-primary btn-md flex-1"
                  >
                    بدء المسح
                  </button>
                ) : (
                  <button
                    onClick={stopCameraScan}
                    className="btn btn-danger btn-md flex-1"
                  >
                    إيقاف المسح
                  </button>
                )}
                <button
                  onClick={closeScanner}
                  className="btn btn-outline btn-md flex-1"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Package Scanner Modal (OCR) */}
      {showPackageScanner && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={closePackageScanner}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">تصوير العلبة</h3>
              <button onClick={closePackageScanner} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="relative bg-black rounded-xl overflow-hidden" style={{ minHeight: '300px' }}>
                <video
                  ref={packageVideoRef}
                  className="w-full h-full object-cover"
                  playsInline
                  muted
                />
                {!packageScanning && !packageImage && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <p className="text-white text-lg font-semibold">اضغط "فتح الكاميرا"</p>
                  </div>
                )}
              </div>
              {packageImage && (
                <img src={packageImage} alt="captured" className="w-full rounded-xl max-h-48 object-contain" />
              )}
              {packageOcrRunning && (
                <div className="flex items-center gap-3 text-gray-700 dark:text-gray-200">
                  <div className="w-6 h-6 border-3 border-accent-500 border-t-transparent rounded-full animate-spin" />
                  <span>جاري استخراج النص من الصورة...</span>
                </div>
              )}
              {packageScanError && (
                <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
                  <p className="text-amber-800 dark:text-amber-200 text-sm">{packageScanError}</p>
                </div>
              )}
              <div className="flex gap-3 flex-wrap">
                <input ref={packageFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { if (e.target.files[0]) { handlePackageFile(e.target.files[0]); e.target.value = '' } }} />
                {!packageScanning && !packageImage && (
                  <>
                    <button onClick={startPackageCamera} className="btn btn-primary btn-md flex-1">
                      فتح الكاميرا
                    </button>
                    <button onClick={() => packageFileRef.current?.click()} className="btn btn-outline btn-md flex-1">
                      اختر من المعرض
                    </button>
                  </>
                )}
                {packageScanning && !packageImage && (
                  <>
                    <button onClick={captureAndOcr} className="btn btn-success btn-md flex-1" disabled={packageOcrRunning}>
                      التقط الصورة
                    </button>
                    <button onClick={() => { stopPackageCamera(); packageFileRef.current?.click() }} className="btn btn-outline btn-md flex-1">
                      اختر من المعرض
                    </button>
                  </>
                )}
                {packageImage && (
                  <button onClick={() => { setPackageImage(null); startPackageCamera() }} className="btn btn-primary btn-md flex-1">
                    إعادة التصوير
                  </button>
                )}
                <button onClick={closePackageScanner} className="btn btn-outline btn-md flex-1">
                  {packageImage ? 'تم' : 'إلغاء'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Product Modal */}
      {showAddProductModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowAddProductModal(false)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">إضافة منتج جديد</h3>
              <button onClick={() => setShowAddProductModal(false)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleAddProduct} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">اسم المنتج</label>
                <input type="text" required value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الاسم العلمي</label>
                <input type="text" required value={productForm.scientific_name} onChange={(e) => setProductForm({ ...productForm, scientific_name: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">السعر</label>
                  <input type="number" step="0.01" required value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الكمية</label>
                  <input type="number" required value={productForm.quantity} onChange={(e) => setProductForm({ ...productForm, quantity: e.target.value })} className="input" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">تاريخ الانتهاء</label>
                  <input type="date" required value={productForm.expiry_date} onChange={(e) => setProductForm({ ...productForm, expiry_date: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الباركود</label>
                  <div className="flex gap-2">
                    <input type="text" value={productForm.barcode} onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })} className="input" />
                    <button type="button" onClick={startCameraScan} className="px-3 py-3 bg-gray-100 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition" title="مسح الباركود بالكاميرا">
                      <svg className="w-5 h-5 text-gray-700 dark:text-gray-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                    </button>
                    <button type="button" onClick={() => openPackageScanner('add')} className="px-3 py-3 bg-accent-50 dark:bg-accent-900/30 border border-accent-200 dark:border-accent-800 rounded-xl hover:bg-accent-100 dark:hover:bg-accent-900/40 transition" title="تصوير العلبة لملء البيانات">
                      <svg className="w-5 h-5 text-accent-700 dark:text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                    </button>
                  </div>
                  {barcodeDetected && <p className="mt-1 text-sm text-success-600">تم المسح: {barcodeDetected}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">حد البونص (شراء)</label>
                  <input type="number" value={productForm.bonus_threshold} onChange={(e) => setProductForm({ ...productForm, bonus_threshold: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">كمية البونص</label>
                  <input type="number" value={productForm.bonus_quantity} onChange={(e) => setProductForm({ ...productForm, bonus_quantity: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">رابط الصورة (اختياري)</label>
                <input type="text" value={productForm.image_path} onChange={(e) => setProductForm({ ...productForm, image_path: e.target.value })} className="input" placeholder="https://.../image.jpg" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">أو رفع صورة (اختياري)</label>
                <input type="file" accept="image/*" onChange={(e) => setProductImage(e.target.files[0])} className="input" />
                {productImage && <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">تم اختيار الصورة: {productImage.name}</div>}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAddProductModal(false)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button type="submit" className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'حفظ المنتج'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {showEditProductModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowEditProductModal(null)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">تعديل المنتج</h3>
              <button onClick={() => setShowEditProductModal(null)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleEditProduct} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">اسم المنتج</label>
                <input type="text" required value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الاسم العلمي</label>
                <input type="text" required value={productForm.scientific_name} onChange={(e) => setProductForm({ ...productForm, scientific_name: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">السعر</label>
                  <input type="number" step="0.01" required value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الكمية</label>
                  <input type="number" required value={productForm.quantity} onChange={(e) => setProductForm({ ...productForm, quantity: e.target.value })} className="input" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">تاريخ الانتهاء</label>
                  <input type="date" required value={productForm.expiry_date} onChange={(e) => setProductForm({ ...productForm, expiry_date: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الباركود</label>
                  <input type="text" value={productForm.barcode} onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })} className="input" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">حد البونص (شراء)</label>
                  <input type="number" value={productForm.bonus_threshold} onChange={(e) => setProductForm({ ...productForm, bonus_threshold: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">كمية البونص</label>
                  <input type="number" value={productForm.bonus_quantity} onChange={(e) => setProductForm({ ...productForm, bonus_quantity: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">رابط الصورة (اختياري)</label>
                <input type="text" value={productForm.image_path} onChange={(e) => setProductForm({ ...productForm, image_path: e.target.value })} className="input" placeholder="https://.../image.jpg" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">أو رفع صورة (اختياري)</label>
                <input type="file" accept="image/*" onChange={(e) => setProductImage(e.target.files[0])} className="input" />
                {productImage && <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">تم اختيار الصورة: {productImage.name}</div>}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowEditProductModal(null)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button type="submit" className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Client Modal */}
      {showAddClientModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowAddClientModal(false)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">إضافة عميل جديد</h3>
              <button onClick={() => setShowAddClientModal(false)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleAddClient} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">اسم العميل</label>
                <input type="text" required value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">البريد الإلكتروني</label>
                  <input type="email" value={clientForm.email} onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الهاتف</label>
                  <input type="text" value={clientForm.phone} onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })} className="input" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">حد الائتمان</label>
                  <input type="number" step="0.01" value={clientForm.credit_limit} onChange={(e) => setClientForm({ ...clientForm, credit_limit: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">المديونية الحالية</label>
                  <input type="number" step="0.01" value={clientForm.current_debt} onChange={(e) => setClientForm({ ...clientForm, current_debt: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">مستوى العضوية</label>
                <select value={clientForm.tier} onChange={(e) => setClientForm({ ...clientForm, tier: e.target.value })} className="select">
                  <option value="Normal">Normal (عادي)</option>
                  <option value="Silver">Silver (فضي)</option>
                  <option value="Gold">Gold (ذهبي)</option>
                  <option value="VIP">VIP (مميز)</option>
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAddClientModal(false)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button type="submit" className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'حفظ العميل'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Invoice Modal */}
      {showInvoiceModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowInvoiceModal(false)}>
          <div className="card w-full max-w-4xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">إنشاء فاتورة جديدة</h3>
              <button onClick={() => setShowInvoiceModal(false)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto max-h-[60vh]">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">اسم العميل (اختياري)</label>
                <input type="text" value={invoiceForm.customerName} onChange={(e) => setInvoiceForm({ ...invoiceForm, customerName: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">رقم الهاتف</label>
                  <input type="text" value={invoiceForm.customerPhone} onChange={(e) => setInvoiceForm({ ...invoiceForm, customerPhone: e.target.value })} className="input" placeholder="مثال: 0770000000" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الموقع</label>
                  <input type="text" value={invoiceForm.customerLocation} onChange={(e) => setInvoiceForm({ ...invoiceForm, customerLocation: e.target.value })} className="input" placeholder="مثال: باب المعظم" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">المجهز (اختياري)</label>
                <select value={invoiceForm.preparer_id} onChange={(e) => setInvoiceForm({ ...invoiceForm, preparer_id: e.target.value })} className="select">
                  <option value="">اختر المجهز...</option>
                  {preparers.map(p => (<option key={p.id} value={p.id}>{p.name}</option>))}
                </select>
              </div>
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-200">المنتجات</label>
                  <button onClick={handleAddInvoiceItem} className="text-accent-600 font-bold hover:text-accent-700">+ إضافة منتج</button>
                </div>
                {invoiceForm.items.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center mb-2">
                    <div className="flex-1">
                      <select value={item.product_id} onChange={(e) => handleInvoiceItemChange(idx, 'product_id', e.target.value)} className="select">
                        <option value="">اختر المنتج...</option>
                        {products.map(p => (<option key={p.id} value={p.id}>{p.name} - {fmtIQD(p.price)}</option>))}
                      </select>
                    </div>
                    <div className="w-24">
                      <input type="number" min="1" value={item.qty} onChange={(e) => handleInvoiceItemChange(idx, 'qty', parseInt(e.target.value) || 1)} className="input" placeholder="الكمية" />
                    </div>
                    <button onClick={() => handleRemoveInvoiceItem(idx)} className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-xl" disabled={invoiceForm.items.length === 1}>🗑️</button>
                  </div>
                ))}
              </div>
              <div className="bg-gray-50 dark:bg-gray-900/60 p-4 rounded-xl">
                <div className="flex justify-between items-center text-xl">
                  <span className="font-bold text-gray-700 dark:text-gray-200">الإجمالي:</span>
                  <div className="text-right">
                    <div className="font-black text-gray-900 dark:text-white">{fmtIQD(calculateInvoiceTotal())}</div>
                    <div className="text-sm text-gray-500">IQD {calculateInvoiceTotalIQD()}</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-6 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60">
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowInvoiceModal(false)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button onClick={handleCreateInvoice} className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'إنشاء الفاتورة'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Marketplace Listing Modal */}
      {showAddListingModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowAddListingModal(false)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">إضافة منتج إلى المتجر</h3>
              <button onClick={() => setShowAddListingModal(false)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleAddListing} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">المنتج</label>
                <select required value={listingForm.product_id} onChange={(e) => { const product = products.find(p => p.id === parseInt(e.target.value)); setListingForm({ ...listingForm, product_id: e.target.value, marketplace_price: product?.price || '' }) }} className="select">
                  <option value="">اختر المنتج...</option>
                  {products.filter(p => !marketplaceListings.some(l => l.product_id === p.id && l.quantity_for_sale > 0)).map(p => (<option key={p.id} value={p.id}>{p.name} - {fmtIQD(p.price)} (المخزون: {p.quantity})</option>))}
                </select>
                {marketplaceListings.some(l => l.quantity_for_sale > 0) && (
                  <p className="mt-1 text-xs text-gray-500">المنتجات المعروضة بالفعل في المتجر لا تظهر هنا لتجنب التكرار.</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">السعر في المتجر</label>
                <input type="number" step="0.01" required value={listingForm.marketplace_price} onChange={(e) => setListingForm({ ...listingForm, marketplace_price: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">نسبة الخصم % (اختياري)</label>
                <div className="relative">
                  <input type="number" min="0" max="100" value={listingForm.discount_percent} onChange={(e) => setListingForm({ ...listingForm, discount_percent: e.target.value })}
                    className="input" />
                  {listingForm.discount_percent > 0 && listingForm.marketplace_price && (
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-red-600 font-bold bg-red-50 dark:bg-red-900/40 px-2 py-1 rounded-lg">
                      بعد الخصم: {fmtIQD(parseFloat(listingForm.marketplace_price) * (1 - parseFloat(listingForm.discount_percent) / 100))}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الكمية المتاحة للبيع</label>
                <input type="number" required min="1" value={listingForm.quantity_for_sale} onChange={(e) => setListingForm({ ...listingForm, quantity_for_sale: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">كمية البونص (اختياري)</label>
                <input type="number" min="0" value={listingForm.bonus_quantity} onChange={(e) => setListingForm({ ...listingForm, bonus_quantity: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">وصف (اختياري)</label>
                <textarea value={listingForm.description} onChange={(e) => setListingForm({ ...listingForm, description: e.target.value })} className="input" rows="3" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAddListingModal(false)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button type="submit" className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'إضافة إلى المتجر'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Preparer Modal */}
      {showAddPreparerModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowAddPreparerModal(false)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">إضافة مجهز جديد</h3>
              <button onClick={() => setShowAddPreparerModal(false)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleAddPreparer} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الاسم</label>
                <input type="text" required value={preparerForm.name} onChange={(e) => setPreparerForm({ ...preparerForm, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الهاتف (اختياري)</label>
                <input type="text" value={preparerForm.phone} onChange={(e) => setPreparerForm({ ...preparerForm, phone: e.target.value })} className="input" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAddPreparerModal(false)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button type="submit" className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'إضافة المجهز'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Preparer Modal */}
      {showEditPreparerModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowEditPreparerModal(null)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">تعديل المجهز</h3>
              <button onClick={() => setShowEditPreparerModal(null)} className="text-gray-500 hover:text-gray-900 p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg">✕</button>
            </div>
            <form onSubmit={handleEditPreparer} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الاسم</label>
                <input type="text" required value={preparerForm.name} onChange={(e) => setPreparerForm({ ...preparerForm, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">الهاتف (اختياري)</label>
                <input type="text" value={preparerForm.phone} onChange={(e) => setPreparerForm({ ...preparerForm, phone: e.target.value })} className="input" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowEditPreparerModal(null)} className="btn btn-outline btn-md flex-1" disabled={submitting}>إلغاء</button>
                <button type="submit" className="btn btn-primary btn-md flex-1" disabled={submitting}>{submitting ? 'جارٍ الحفظ...' : 'تعديل المجهز'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Inventory
