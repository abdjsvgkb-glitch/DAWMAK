import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import axios from '../axios.js'
import Quagga from '@ericblade/quagga2'
import Tesseract from 'tesseract.js'
import { fmtIQD } from '../utils/money.js'

const CAPTAIN_ICON = '<div style="width:18px;height:18px;border-radius:50%;background:#ef4444;border:3px solid #fff;box-shadow:0 0 0 4px rgba(239,68,68,.35);"></div>'

function LiveTrackMap({ orderId, point, name }) {
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (window.L) { setReady(true); return }
    const check = setInterval(() => {
      if (window.L) { clearInterval(check); setReady(true) }
    }, 300)
    return () => clearInterval(check)
  }, [])

  useEffect(() => {
    if (!ready || !point) return
    const container = document.getElementById(`leaflet-map-${orderId}`)
    if (!container) return
    if (!mapRef.current) {
      mapRef.current = window.L.map(container, { zoomControl: false }).setView([point.lat, point.lng], 14)
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(mapRef.current)
      const icon = window.L.divIcon({ html: CAPTAIN_ICON, className: '', iconSize: [18, 18], iconAnchor: [9, 9] })
      markerRef.current = window.L.marker([point.lat, point.lng], { icon }).addTo(mapRef.current)
        .bindPopup(name || 'المندوب')
    } else {
      markerRef.current.setLatLng([point.lat, point.lng])
      mapRef.current.panTo([point.lat, point.lng])
    }
  }, [ready, point, orderId, name])

  useEffect(() => () => {
    if (mapRef.current) {
      mapRef.current.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  return <div id={`leaflet-map-${orderId}`} className="w-full h-48 rounded-xl z-0" />
}

function Marketplace({ initialTab = 'store', activeCategory, selectedWarehouse, warehouses, discounts }) {
  const [stage, setStage] = useState('vendors')
  const [vendors, setVendors] = useState([])
  const [selectedVendor, setSelectedVendor] = useState(null)
  const [vendorProducts, setVendorProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([])
  const [showCart, setShowCart] = useState(false)
  const [customerPhone, setCustomerPhone] = useState(localStorage.getItem('marketplace_phone') || '')
  const [customerLocation, setCustomerLocation] = useState(localStorage.getItem('marketplace_location') || '')
  const [sendLiveLocation, setSendLiveLocation] = useState(false)
  const [liveCoords, setLiveCoords] = useState('')
  const [locationBusy, setLocationBusy] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [showOffersOnly, setShowOffersOnly] = useState(false)
  const [sortBy, setSortBy] = useState('default')
  const [priceRange, setPriceRange] = useState({ min: '', max: '' })
  const [addedAnimation, setAddedAnimation] = useState(null)
  const [stageTransition, setStageTransition] = useState(false)
  const [activeTab, setActiveTab] = useState(initialTab)
  useEffect(() => {
    setActiveTab(initialTab)
    if (initialTab === 'orders') fetchMyOrders()
  }, [initialTab])
  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [myRatings, setMyRatings] = useState({})
  const [myOrderRatings, setMyOrderRatings] = useState({})
  const [ratingModal, setRatingModal] = useState(null)
  const [orderRatingModal, setOrderRatingModal] = useState(null)
  const [orderRatingValue, setOrderRatingValue] = useState(0)
  const [orderRatingReview, setOrderRatingReview] = useState('')
  const [ratingValue, setRatingValue] = useState(0)
  const [ratingReview, setRatingReview] = useState('')
  const [supportMsgs, setSupportMsgs] = useState([])
  const [supportSubject, setSupportSubject] = useState('')
  const [supportMessage, setSupportMessage] = useState('')
  const [supportLoading, setSupportLoading] = useState(false)
  const [supportSuccess, setSupportSuccess] = useState(false)
  const [expandedOrder, setExpandedOrder] = useState(null)
  const [liveTrack, setLiveTrack] = useState({})
  const [offers, setOffers] = useState([])
  const [offersLoading, setOffersLoading] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [settingsPhone, setSettingsPhone] = useState(localStorage.getItem('marketplace_phone') || '')
  const [settingsLocation, setSettingsLocation] = useState(localStorage.getItem('marketplace_location') || '')
  const [showScanner, setShowScanner] = useState(false)
  const [scanMode, setScanMode] = useState(null)
  const [manualBarcode, setManualBarcode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  const [packageImage, setPackageImage] = useState(null)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const topRef = useRef(null)
  const streamRef = useRef(null)
  const onDetectedRef = useRef(null)

  const stopScanner = useCallback(() => {
    if (streamRef.current) {
      try { streamRef.current.getTracks().forEach(t => t.stop()) } catch (_) {}
      streamRef.current = null
    }
  }, [])

  const hasFilters = showOffersOnly || sortBy !== 'default' || priceRange.min || priceRange.max || search

  useEffect(() => {
    fetchVendors()
  }, [])

  const fetchVendors = async () => {
    setLoading(true)
    try {
      const response = await axios.get('vendors')
      const allVendors = Array.isArray(response.data) ? response.data : []
      // Keep local E2E fixtures from flooding the seller list after repeated runs.
      // Retain the newest fixture for each displayed name so the current audit run remains usable.
      const newestAuditVendorByName = new Map()
      allVendors.filter(v => v.email?.toLowerCase().endsWith('@dawmak-audit.test')).forEach(v => {
        const name = v.store_name || v.name || v.email
        const current = newestAuditVendorByName.get(name)
        if (!current || Number(v.id) > Number(current.id)) newestAuditVendorByName.set(name, v)
      })
      setVendors(allVendors.filter(v => !v.email?.toLowerCase().endsWith('@dawmak-audit.test')
        || newestAuditVendorByName.get(v.store_name || v.name || v.email) === v))
    } catch (err) {
      console.error(err.response?.data || err)
    } finally {
      setLoading(false)
    }
  }

  const selectVendor = async (vendor) => {
    setStageTransition(true)
    setTimeout(async () => {
      setSelectedVendor(vendor)
      setStage('storefront')
      setShowOffersOnly(false)
      setSortBy('default')
      setPriceRange({ min: '', max: '' })
      setLoading(true)
      try {
        const response = await axios.get(`marketplace/listings?vendor_id=${vendor.id}`)
        const data = response.data || []
        setVendorProducts(Array.isArray(data) ? data : (data.listings || data.products || []))
      } catch (err) {
        console.error(err)
        setVendorProducts([])
      } finally {
        setLoading(false)
        fetchMyRatings()
        setTimeout(() => setStageTransition(false), 50)
        topRef.current?.scrollIntoView({ behavior: 'smooth' })
      }
    }, 200)
  }

  const backToVendors = () => {
    setStageTransition(true)
    setTimeout(() => {
      setStage('vendors')
      setSelectedVendor(null)
      setVendorProducts([])
      setTimeout(() => setStageTransition(false), 50)
    }, 200)
  }

  const clearFilters = () => {
    setSearch('')
    setShowOffersOnly(false)
    setSortBy('default')
    setPriceRange({ min: '', max: '' })
  }

  const handleAddToCart = (listing, vendorOverride) => {
    const vendor = vendorOverride || selectedVendor
    if (!listing || !vendor) return

    const product = listing.product || listing
    const listingId = listing.id ?? listing.listing_id
    const basePrice = parseFloat(listing.marketplace_price ?? listing.price ?? product.price ?? 0)
    const discountPct = parseFloat(listing.discount_percent) || 0
    const price = discountPct > 0 ? basePrice * (1 - discountPct / 100) : basePrice
    const maxQty = listing.quantity_for_sale ?? listing.stock ?? Infinity
    const productId = product.id ?? listing.product_id ?? listing.productId
    const name = product.name || listing.name || 'منتج'
    const scientificName = product.scientific_name || listing.scientific_name || ''
    const vendorName = vendor.store_name || vendor.name || ''
    const imagePath = product.image_path || null
    const bonusQty = listing.bonus_quantity || 0

    setCart((prevCart) => {
      if (prevCart.length > 0) {
        const firstCartVendorId = prevCart[0].vendor_id
        if (firstCartVendorId !== vendor.id) {
          if (confirm('السلة تحتوي على منتجات من مذخر آخر. هل تريد تفريغ السلة وإضافة هذا المنتج؟')) {
            setAddedAnimation(listingId); setTimeout(() => setAddedAnimation(null), 1000)
            return [{
              id: listingId, listing_id: listingId, product_id: productId,
              name, scientific_name: scientificName, price,
              formatted_price: `${price.toLocaleString('en-US')} د.ع${discountPct > 0 ? ' (خصم ' + discountPct + '%)' : ''}`, qty: 1,
              vendor_id: vendor.id, vendor_name: vendorName, max_qty: maxQty,
              image: imagePath, original_price: discountPct > 0 ? basePrice : null, bonus_quantity: bonusQty
            }]
          }
          return prevCart
        }
      }

      const existingItem = prevCart.find(item => item.id === listingId)
      if (existingItem) {
        setAddedAnimation(listingId); setTimeout(() => setAddedAnimation(null), 1000)
        return prevCart.map(item =>
          item.id === listingId ? { ...item, qty: Math.min(item.qty + 1, maxQty) } : item
        )
      }

      setAddedAnimation(listingId); setTimeout(() => setAddedAnimation(null), 1000)
      return [...prevCart, {
        id: listingId, listing_id: listingId, product_id: productId,
        name, scientific_name: scientificName, price,
        formatted_price: `${price.toLocaleString('en-US')} د.ع${discountPct > 0 ? ' (خصم ' + discountPct + '%)' : ''}`, qty: 1,
        vendor_id: vendor.id, vendor_name: vendorName, max_qty: maxQty,
        image: imagePath, original_price: discountPct > 0 ? basePrice : null, bonus_quantity: bonusQty
      }]
    })
  }

  const removeFromCart = (id) => {
    setCart(cart.filter(item => item.id !== id))
  }

  const updateCartQty = (id, qty) => {
    if (qty <= 0) {
      removeFromCart(id)
    } else {
      setCart(cart.map(item => item.id === id ? { ...item, qty } : item))
    }
  }

  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0)

  const fetchLiveLocation = () => {
    setLocationBusy(true)
    setLocationError('')
    if (!navigator.geolocation) {
      setLocationBusy(false)
      setLocationError('المتصفح لا يدعم تحديد الموقع')
      setSendLiveLocation(false)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`
        setLiveCoords(coords)
        setLocationBusy(false)
        setLocationError('')
      },
      () => {
        setLocationBusy(false)
        setLiveCoords('')
        setSendLiveLocation(false)
        setLocationError('تعذر الوصول لموقعك — تأكد من تفعيل GPS أو أعد المحاولة')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const toggleLiveLocation = (checked) => {
    setSendLiveLocation(checked)
    if (checked) {
      fetchLiveLocation()
    } else {
      setLiveCoords('')
      setLocationError('')
    }
  }

  const checkMinOrderMet = () => {
    if (cart.length === 0 || !selectedVendor) return false
    return cartTotal >= Number(selectedVendor.min_order_amount ?? 0)
  }

  const placeOrder = async () => {
    if (cart.length === 0) { alert('السلة فارغة. أضف مواد قبل إرسال الطلب.'); return }
    if (!checkMinOrderMet()) {
      alert(`الحد الأدنى للطلب من هذا المذخر هو ${fmtIQD(Number(selectedVendor?.min_order_amount ?? 0))}.`)
      return
    }
    if (!customerPhone.trim() || !customerLocation.trim()) {
      alert('يرجى إدخال رقم الهاتف والموقع لإكمال الطلب')
      return
    }

    try {
      const selectedVendorId = selectedVendor?.id ?? null
      await axios.post('/orders', {
        items: cart.map(item => ({
          listing_id: item.listing_id, product_id: item.product_id,
          quantity: item.qty, price: item.price
        })),
        client_id: null, drug_store_id: selectedVendorId, supplier_id: selectedVendorId,
        selected_supplier_id: selectedVendorId, supplier: selectedVendorId,
        customer_name: user?.store_name || user?.name || '',
        customer_phone: customerPhone.trim(), customer_location: customerLocation.trim(),
        customer_coords: liveCoords || null,
        payment_method: 'cash', amount_paid: parseFloat(cartTotal.toFixed(2)),
      })
      alert('تم إرسال الطلب إلى المذخر، انتظر الموافقة أو الرفض.')
      setCart([]); setCustomerPhone(''); setCustomerLocation(''); setShowCart(false)
      setSendLiveLocation(false); setLiveCoords(''); setLocationError('')
    } catch (err) {
      console.error(err.response?.data || err)
      alert(err.response?.data?.message || err.message || 'حدث خطأ أثناء إرسال الطلب')
    }
  }

  const [vendorFilter, setVendorFilter] = useState('all')
  const [vendorSort, setVendorSort] = useState('default')

  const filteredVendors = useMemo(() => {
    let result = vendors.filter(v =>
      v.name.toLowerCase().includes(search.toLowerCase()) ||
      (v.store_name && v.store_name.toLowerCase().includes(search.toLowerCase()))
    )

    if (vendorFilter === 'offers') result = result.filter(v => v.has_active_offers)
    if (vendorFilter === 'trusted') result = result.filter(v => v.is_trusted)

    if (vendorSort === 'rating') {
      result = [...result].sort((a, b) => (b.average_rating || 0) - (a.average_rating || 0))
    } else if (vendorSort === 'products') {
      result = [...result].sort((a, b) => (b.active_products_count || 0) - (a.active_products_count || 0))
    }

    return result
  }, [vendors, search, vendorFilter, vendorSort])

  const filteredProducts = useMemo(() => {
    let result = vendorProducts.filter(listing => {
      const p = listing.product || {}
      const name = (p.name || listing.name || '').toLowerCase()
      const sci = (p.scientific_name || listing.scientific_name || '').toLowerCase()
      const code = String(p.barcode || listing.barcode || '').toLowerCase()
      const q = search.toLowerCase().trim()
      if (q && !name.includes(q) && !sci.includes(q) && !code.includes(q)) return false
      if (showOffersOnly && (!listing.discount_percent || listing.discount_percent <= 0)) return false
      const origPrice = parseFloat(listing.marketplace_price)
      const discPct = parseFloat(listing.discount_percent) || 0
      const effPrice = discPct > 0 ? origPrice * (1 - discPct / 100) : origPrice
      if (priceRange.min && effPrice < parseFloat(priceRange.min)) return false
      if (priceRange.max && effPrice > parseFloat(priceRange.max)) return false
      return true
    })
    if (sortBy === 'price-asc') result = [...result].sort((a, b) => {
      const pa = parseFloat(a.marketplace_price) * (1 - (parseFloat(a.discount_percent)||0)/100)
      const pb = parseFloat(b.marketplace_price) * (1 - (parseFloat(b.discount_percent)||0)/100)
      return pa - pb
    })
    if (sortBy === 'price-desc') result = [...result].sort((a, b) => {
      const pa = parseFloat(a.marketplace_price) * (1 - (parseFloat(a.discount_percent)||0)/100)
      const pb = parseFloat(b.marketplace_price) * (1 - (parseFloat(b.discount_percent)||0)/100)
      return pb - pa
    })
    if (sortBy === 'name') result = [...result].sort((a, b) => {
      const na = (a.product?.name || a.name || '').toLowerCase()
      const nb = (b.product?.name || b.name || '').toLowerCase()
      return na.localeCompare(nb)
    })
    return result
  }, [vendorProducts, search, showOffersOnly, sortBy, priceRange])

  const discountedCount = vendorProducts.filter(l => l.discount_percent > 0).length

  const activeVendor = selectedVendor
  const user = JSON.parse(localStorage.getItem('user') || 'null')

  const fetchMyOrders = async () => {
    setOrdersLoading(true)
    try {
      const res = await axios.get('/orders')
      let data = res.data || []
      if (!Array.isArray(data)) data = data.orders || data.data || []
      const marketplaceOrders = data.filter(o => {
        const items = o.items || o.order_items || o.orderItems || []
        return items.some(item => item.listing_id)
      }).map(o => ({
        ...o,
        items: o.items || o.order_items || o.orderItems || [],
      }))
      setOrders(marketplaceOrders)
    } catch (err) {
      console.error(err)
    } finally {
      setOrdersLoading(false)
    }
  }

  // تحميل مكتبة Leaflet مرة واحدة
  useEffect(() => {
    if (window.L) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
    document.head.appendChild(link)
    const script = document.createElement('script')
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    script.async = true
    document.head.appendChild(script)
  }, [])

  // تتبع حي: استعلام كل 5 ثوانٍ للطلبات التي استلمها المندوب
  useEffect(() => {
    const active = orders.filter(o => o.delivery && o.delivery.status === 'received')
    if (active.length === 0) return
    const poll = async () => {
      for (const o of active) {
        try {
          const res = await axios.get(`/orders/${o.id}/delivery-tracking`)
          const d = res.data
          if (d.status === 'received' && d.location_lat && d.location_lng) {
            setLiveTrack(prev => ({
              ...prev,
              [o.id]: { lat: d.location_lat, lng: d.location_lng, updated_at: d.location_updated_at },
            }))
          } else if (d.status !== 'received') {
            setLiveTrack(prev => { const n = { ...prev }; delete n[o.id]; return n })
            fetchMyOrders()
          }
        } catch (e) { /* تجاهل */ }
      }
    }
    poll()
    const iv = setInterval(poll, 5000)
    return () => clearInterval(iv)
  }, [orders])

  const fetchMyRatings = async () => {
    try {
      const res = await axios.get('/ratings')
      const data = res.data || []
      const listingMap = {}
      const orderMap = {}
      data.forEach(r => {
        if (r.listing_id) listingMap[r.listing_id] = r
        if (r.order_id) orderMap[r.order_id] = r
      })
      setMyRatings(listingMap)
      setMyOrderRatings(orderMap)
    } catch (err) {
      console.error(err)
    }
  }

  const submitOrderRating = async () => {
    if (!orderRatingModal || orderRatingValue === 0) return
    try {
      const res = await axios.post('/ratings', {
        order_id: orderRatingModal.order_id,
        rating: orderRatingValue,
        review: orderRatingReview,
      })
      setMyOrderRatings(prev => ({ ...prev, [orderRatingModal.order_id]: res.data }))
      setOrderRatingModal(null)
      setOrderRatingValue(0)
      setOrderRatingReview('')
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.message || 'تعذر إرسال التقييم.')
    }
  }

  const fetchSupportMessages = async () => {
    try {
      const res = await axios.get('/support/messages')
      setSupportMsgs(res.data || [])
    } catch (err) {
      console.error(err)
    }
  }

  const fetchOffers = async () => {
    setOffersLoading(true)
    try {
      const res = await axios.get('/marketplace/offers')
      setOffers(res.data || [])
    } catch (err) {
      console.error(err)
    } finally {
      setOffersLoading(false)
    }
  }

  const handleBarcodeDetected = async (barcode) => {

    stopScanner()
    setScanning(true)
    setScanError('')
    try {
      const res = await axios.get(`/products/by-barcode/${barcode}`)
      const product = res.data
      if (!product || !product.id) {
        setScanError('لم يتم العثور على منتج بهذا الباركود')
        setScanning(false)
        return
      }

      if (stage === 'vendors') {
        const listRes = await axios.get(`/marketplace/listings?product_id=${product.id}`)
        const listings = listRes.data || []
        if (listings.length > 0) {
          const vendor = listings[0].makhkhir
          if (vendor) {
            setSearch('')
            setShowScanner(false)
            selectVendor(vendor)
            return
          }
        }
        setSearch(product.name)
        setShowScanner(false)
      } else {
        setSearch(product.name)
        setShowScanner(false)
      }
      setScanning(false)
    } catch (err) {
      if (err.response?.status === 404) {
        setScanError('لم يتم العثور على منتج بهذا الباركود')
      } else {
        setScanError('حدث خطأ أثناء البحث. حاول مرة أخرى.')
      }
    } finally {
      setScanning(false)
    }
  }

  const captureAndDecode = async () => {
    if (!videoRef.current || !canvasRef.current) return
    setScanning(true)
    setScanError('')

    const video = videoRef.current
    const canvas = canvasRef.current
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) { setScanning(false); setScanError('خطأ في التقاط الصورة'); return }

    let barcode = null

    try {
      if ('BarcodeDetector' in window) {
        const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'codabar', 'itf'] })
        const results = await detector.detect(canvas)
        if (results.length > 0) barcode = results[0].rawValue
      }
    } catch (_) {}

    if (!barcode) {
      try {
        barcode = await new Promise(resolve => {
          Quagga.decodeSingle({
            src: canvas.toDataURL('image/jpeg', 0.9),
            numOfWorkers: 0,
            inputStream: { size: 800 },
            decoder: { readers: ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader', 'code_128_reader', 'code_39_reader', 'codabar_reader'] },
            locate: true,
          }, result => {
            resolve(result?.codeResult?.code || null)
          })
        })
      } catch (_) {}
    }

    setScanning(false)

    if (barcode) {
      await handleBarcodeDetected(barcode)
    } else {
      setScanError('لم يتم التعرف على الباركود. حاول مرة أخرى أو استخدم الإدخال اليدوي.')
    }
  }

  useEffect(() => {
    if (scanMode === 'camera-live' && showScanner) {
      let cancelled = false
      setScanError('')

      if (!navigator.mediaDevices?.getUserMedia) {
        setScanError('المتصفح لا يدعم الكاميرا')
        return
      }

      navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      }).then(stream => {
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play()
        }
      }).catch(err => {
        if (!cancelled) {
          const msg = (err + '').toLowerCase()
          if (msg.includes('notallowed') || msg.includes('permission')) {
            setScanError('الرجاء السماح للكاميرا في إعدادات المتصفح')
          } else if (msg.includes('notfound') || msg.includes('no camera')) {
            setScanError('لا توجد كاميرا متاحة')
          } else {
            setScanError('تعذر تشغيل الكاميرا. جرب الإدخال اليدوي.')
          }
        }
      })

      return () => { cancelled = true; stopScanner() }
    }
  }, [scanMode, showScanner])

  const startCamera = () => {
    setScanMode('camera-live')
    setScanError('')
  }

  const handleImageScan = async (file) => {
    if (!file) return
    setScanMode('processing')
    setScanning(true)
    setScanError('')

    const url = URL.createObjectURL(file)
    try {
      let barcode = null

      if ('BarcodeDetector' in window) {
        try {
          const img = new Image()
          await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url })
          const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'codabar', 'itf'] })
          const results = await detector.detect(img)
          if (results.length > 0) barcode = results[0].rawValue
        } catch (_) {}
      }

      if (!barcode) {
        try {
          barcode = await new Promise((resolve) => {
            Quagga.decodeSingle({
              src: url,
              numOfWorkers: 0,
              inputStream: { size: 640 },
              decoder: { readers: ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader', 'code_128_reader', 'code_39_reader'] },
              locate: true,
            }, (result) => {
              resolve(result?.codeResult?.code || null)
            })
          })
        } catch (_) {}
      }

      if (barcode) {
        URL.revokeObjectURL(url)
        await handleBarcodeDetected(barcode)
        return
      }

      // OCR: backend endpoint first, then Tesseract.js fallback
      setScanError('جاري استخراج النص من الصورة...')
      try {
        let rawText = ''

        // 1) Backend OCR endpoint (uses system Tesseract - most reliable)
        try {
          const img = new Image()
          await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url })
          const c = document.createElement('canvas')
          c.width = img.naturalWidth; c.height = img.naturalHeight
          c.getContext('2d').drawImage(img, 0, 0)
          const dataUrl = c.toDataURL('image/jpeg', 0.92)
          const ocrRes = await axios.post('/ocr', { image: dataUrl })
          rawText = (ocrRes.data?.text || '').trim()
        } catch (_) {}

        // 2) Fallback: Tesseract.js with ImageData (most reliable input format)
        if (!rawText) {
          try {
            const imgEl = new Image()
            await new Promise((resolve, reject) => { imgEl.onload = resolve; imgEl.onerror = reject; imgEl.src = url })
            const c = document.createElement('canvas')
            const MAX = 1500
            let w = imgEl.naturalWidth, h = imgEl.naturalHeight
            if (w > MAX) { h = Math.round(h * MAX / w); w = MAX }
            if (h > MAX) { w = Math.round(w * MAX / h); h = MAX }
            c.width = w; c.height = h
            const ctx = c.getContext('2d')
            ctx.drawImage(imgEl, 0, 0, w, h)
            const imageData = ctx.getImageData(0, 0, w, h)
            const p = imageData.data
            // Grayscale + contrast stretch
            let mi = 255, ma = 0
            for (let i = 0; i < p.length; i += 4) { const g = 0.299*p[i] + 0.587*p[i+1] + 0.114*p[i+2]; p[i]=p[i+1]=p[i+2]=g; if(g<mi)mi=g; if(g>ma)ma=g }
            const rng = ma - mi
            if (rng > 15) { for (let i = 0; i < p.length; i += 4) { let v = ((p[i] - mi) / rng) * 255; if(v<20)v=0; if(v>235)v=255; p[i]=p[i+1]=p[i+2]=v; } }
            ctx.putImageData(imageData, 0, 0)
            let ocrData
            try { ocrData = await Tesseract.recognize(c, 'eng', { logger: () => {} }) } catch (_) {}
            if (!ocrData?.data?.text?.trim()) { try { ocrData = await Tesseract.recognize(c, 'ara+eng', { logger: () => {} }) } catch (_) {} }
            rawText = ocrData?.data?.text?.trim() || ''
          } catch (_) {}
        }

        console.log('OCR raw output:', rawText)

        if (!rawText) {
          setPackageImage(url); setScanMode('package-result')
          setScanError('لم يتم العثور على نص. حاول تصوير العلبة من زاوية أخرى مع إضاءة جيدة.')
          setScanning(false); return
        }

        const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 2)
        const words = rawText.split(/[\s\n]+/).filter(w => w.length > 2)
        const candidatesSet = new Set()
        lines.sort((a, b) => b.length - a.length).forEach(l => candidatesSet.add(l))
        words.forEach(w => candidatesSet.add(w))
        if (words.length >= 2) {
          candidatesSet.add(words.join(' '))
          for (let i = 0; i < Math.min(words.length, 5); i++) {
            for (let j = i + 1; j < Math.min(i + 3, words.length); j++) {
              candidatesSet.add(words.slice(i, j + 1).join(' '))
            }
          }
        }
        const candidates = [...candidatesSet]

        let foundProduct = null, bestSearchText = ''
        for (const c of candidates) {
          if (foundProduct) break
          const text = c.replace(/[^a-zA-Z\u0600-\u06FF0-9\s\-]/g, '').trim()
          if (text.length < 3) continue
          bestSearchText = text
          try {
            const res = await axios.get(`/marketplace/listings?search=${encodeURIComponent(text)}&limit=3`)
            const list = res.data || []
            if (list.length > 0) { foundProduct = list[0]; break }
          } catch (_) {}
        }

        if (foundProduct) {
          URL.revokeObjectURL(url)
          const v = foundProduct.makhkhir
          const pn = foundProduct.product?.name || foundProduct.name || bestSearchText
          if (v?.id) { setSearch(pn); setShowScanner(false); selectVendor(v); return }
          setSearch(pn); setShowScanner(false); return
        }

        setPackageImage(url); setScanMode('package-result')
        const displayText = words.join(' ') || lines[0] || rawText.slice(0, 100)
        setSearch(displayText.slice(0, 100))
        setScanError(`النص: "${displayText.slice(0, 100)}". صحّح ثم اضغط بحث.`)
        setScanning(false)
      } catch (ocrErr) {
        console.error('OCR error:', ocrErr)
        setPackageImage(url)
        setScanMode('package-result')
        setScanError('خطأ في قراءة الصورة: ' + (ocrErr.message || ''))
        setScanning(false)
      }

      setPackageImage(url)
      setScanMode('package-result')
      setScanError('لم نجد باركود في الصورة. اكتب اسم الدواء للبحث.')
    } catch (err) {
      console.error(err)
      setPackageImage(url)
      setScanMode('package-result')
      setScanError('لم نجد باركود في الصورة. اكتب اسم الدواء للبحث.')
    } finally {
      setScanning(false)
    }
  }
  onDetectedRef.current = handleBarcodeDetected

  const handleManualBarcodeSearch = async () => {
    if (!manualBarcode.trim()) return
    await handleBarcodeDetected(manualBarcode.trim())
  }

  const saveSettings = () => {
    localStorage.setItem('marketplace_phone', settingsPhone)
    localStorage.setItem('marketplace_location', settingsLocation)
    setCustomerPhone(settingsPhone)
    setCustomerLocation(settingsLocation)
    setShowSettings(false)
  }

  useEffect(() => {
    fetchOffers()
    return () => { stopScanner() }
  }, [])

  const submitRating = async () => {
    if (!ratingModal || ratingValue === 0) return
    try {
      const res = await axios.post('/ratings', {
        listing_id: ratingModal.listing_id,
        product_id: ratingModal.product_id,
        rating: ratingValue,
        review: ratingReview,
      })
      setMyRatings(prev => ({ ...prev, [ratingModal.listing_id]: res.data }))
      setRatingModal(null)
      setRatingValue(0)
      setRatingReview('')
    } catch (err) {
      console.error(err)
    }
  }

  const submitSupport = async () => {
    if (!supportSubject.trim() || !supportMessage.trim()) return
    setSupportLoading(true)
    try {
      await axios.post('/support/messages', {
        subject: supportSubject,
        message: supportMessage,
      })
      setSupportSubject('')
      setSupportMessage('')
      setSupportSuccess(true)
      setTimeout(() => setSupportSuccess(false), 3000)
      fetchSupportMessages()
    } catch (err) {
      console.error(err)
    } finally {
      setSupportLoading(false)
    }
  }

  const orderStatusSteps = ['pending', 'approved', 'accepted', 'preparing', 'completed']
  const orderStatusLabels = { pending: 'قيد الانتظار — بانتظار اعتماد المذخر', approved: 'اعتمد المذخر الطلب وحدد المجهز', accepted: 'تم القبول', preparing: 'قيد التحضير', completed: 'تم التسليم', rejected: 'مرفوض', returned: 'مرتجع' }
  const orderStatusColors = { pending: 'bg-amber-100 text-amber-800', approved: 'bg-violet-100 text-violet-800', accepted: 'bg-blue-100 text-blue-800', preparing: 'bg-indigo-100 text-indigo-800', completed: 'bg-emerald-100 text-emerald-800', rejected: 'bg-red-100 text-red-800', returned: 'bg-gray-100 text-gray-800' }

  const StarRating = ({ value, onChange, size = 'md' }) => (
    <div className={`flex gap-0.5 ${size === 'lg' ? 'text-2xl' : 'text-lg'}`}>
      {[1,2,3,4,5].map(star => (
        <button key={star} type="button" onClick={() => onChange?.(star)}
          className={`${onChange ? 'cursor-pointer hover:scale-110' : 'cursor-default'} transition-all ${star <= value ? 'text-amber-400' : 'text-gray-300'}`}>
          <svg className={size === 'lg' ? 'w-7 h-7' : 'w-5 h-5'} fill="currentColor" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        </button>
      ))}
    </div>
  )

  return (
    <div className="space-y-6 overflow-hidden max-w-full" ref={topRef}>
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 p-4 md:p-6 shadow-elevated border border-brand-700/30">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(47,111,224,0.15)_0%,_transparent_60%)]"></div>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,_rgba(16,185,129,0.10)_0%,_transparent_50%)]"></div>
        <div className="absolute top-0 left-0 w-72 h-72 bg-accent-400/10 rounded-full -translate-y-1/2 -translate-x-1/2 blur-3xl"></div>
        <div className="absolute bottom-0 right-0 w-56 h-56 bg-emerald-500/10 rounded-full translate-y-1/2 translate-x-1/2 blur-2xl"></div>
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-accent-300/25 to-transparent"></div>
        <div className="relative z-10 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-lg border border-white/10 flex-shrink-0">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
          </div>
          <div className="flex-1">
            <h1 className="text-xl md:text-2xl font-black text-white drop-shadow-lg">المتجر</h1>
            <p className="text-white/70 text-xs md:text-sm">اختر المذخر الذي تريد الشراء منه</p>
          </div>
          <button onClick={() => {
              setSettingsPhone(localStorage.getItem('marketplace_phone') || '')
              setSettingsLocation(localStorage.getItem('marketplace_location') || '')
              setShowSettings(true)
            }}
            className="flex items-center justify-center w-9 h-9 bg-white/15 backdrop-blur-md text-white rounded-xl hover:bg-white/30 hover:shadow-lg border border-white/10 transition-all"
            title="الإعدادات">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
          <button onClick={() => setShowCart(true)}
            className="relative flex items-center gap-2 px-3.5 py-2 bg-white/15 backdrop-blur-md text-white rounded-xl font-bold text-xs hover:bg-white/30 hover:shadow-lg border border-white/10 transition-all">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <span className="hidden sm:inline">السلة</span>
            {cart.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-red-500 text-white text-[8px] rounded-full flex items-center justify-center font-bold shadow-lg ring-2 ring-white/30">
                {cart.length}
              </span>
            )}
          </button>
        </div>
        {/* Search */}
        {(activeTab === 'store') && (
        <div className="relative mt-3 max-w-lg">
          <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder={stage === 'vendors' ? 'ابحث عن مذخر...' : 'ابحث بالاسم أو المادة الفعالة أو الباركود...'}
            className="w-full pr-9 pl-9 py-2 bg-white/15 backdrop-blur-md border border-blue-300/25 rounded-xl text-sm text-white placeholder-white/50 focus:outline-none focus:bg-white/20 focus:border-blue-300/50 focus:shadow-lg transition-all" />
          <button onClick={() => { stopScanner(); setScanMode(null); setScanError(''); setManualBarcode(''); setShowScanner(true) }}
            className="absolute left-2 top-1/2 -translate-y-1/2 text-white/60 hover:text-white transition-all p-1 hover:bg-white/10 rounded-lg"
            title="تصوير الباركود">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </button>
          {search && (
            <button onClick={() => setSearch('')}
              className="absolute left-8 top-1/2 -translate-y-1/2 text-white/60 hover:text-white transition-all">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
        )}
      </div>

      {/* Tab Bar */}
      <div className="flex gap-1.5 bg-white rounded-2xl p-1.5 shadow-sm border border-gray-200/70">
        {[
          { key: 'store', label: 'المتجر', icon: 'M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z' },
          { key: 'orders', label: 'طلباتي', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
          { key: 'support', label: 'الدعم', icon: 'M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z' },
        ].map(tab => (
          <button key={tab.key} onClick={() => { setActiveTab(tab.key); if (tab.key === 'store') fetchOffers(); if (tab.key === 'orders') fetchMyOrders(); if (tab.key === 'support') fetchSupportMessages(); }}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all ${
              activeTab === tab.key
                ? 'bg-accent-600 text-white shadow-md shadow-accent-600/20'
                : 'text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800'
            }`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={tab.icon} />
            </svg>
            {tab.label}
            {tab.key === 'orders' && orders.length > 0 && (
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${activeTab === 'orders' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'}`}>{orders.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* Quick Stats */}
      {activeTab === 'store' && stage === 'vendors' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'طلبات مفتوحة',
              value: orders.filter(o => !['completed', 'rejected', 'returned'].includes(o.status || 'pending')).length,
              icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
              color: 'from-blue-500 to-blue-600', bg: 'bg-blue-50', text: 'text-blue-700',
            },
            {
              label: 'قيد التوصيل',
              value: orders.filter(o => o.delivery && ['assigned', 'accepted', 'received'].includes(o.delivery.status)).length,
              icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
              color: 'from-emerald-500 to-emerald-600', bg: 'bg-emerald-50', text: 'text-emerald-700',
            },
            {
              label: 'مشتريات هذا الشهر',
              value: fmtIQD(orders.filter(o => {
                const d = new Date(o.created_at)
                const now = new Date()
                return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
              }).reduce((s, o) => s + parseFloat(o.total_amount || 0), 0)),
              icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
              color: 'from-amber-500 to-amber-600', bg: 'bg-amber-50', text: 'text-amber-700',
            },
            {
              label: 'عروض جديدة',
              value: offers.length,
              icon: 'M17.707 9.293a1 1 0 010 1.414l-7 7a1 1 0 01-1.414 0l-7-7A.997.997 0 012 10V5a3 3 0 013-3h5c.256 0 .512.098.707.293l7 7zM5 6a1 1 0 100-2 1 1 0 000 2z',
              color: 'from-rose-500 to-rose-600', bg: 'bg-rose-50', text: 'text-rose-700',
            },
          ].map((stat, i) => (
            <div key={i} className="card p-3 flex items-center gap-2.5">
              <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${stat.color} flex items-center justify-center shadow-sm flex-shrink-0`}>
                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={stat.icon} />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="font-black text-gray-900 text-sm truncate">{stat.value}</p>
                <p className="text-[9px] text-gray-500 truncate">{stat.label}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Trust & Safety Strip */}
      {activeTab === 'store' && stage === 'vendors' && !loading && (
        <div className="bg-gradient-to-l from-brand-800 to-brand-700 rounded-2xl p-4 shadow-sm">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { icon: 'M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z', label: 'مذاخر موثوقة' },
              { icon: 'M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z', label: 'طلبات آمنة', alt: true },
              { icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z', label: 'تتبع الطلبات لحظة بلحظة' },
              { icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z', label: 'دعم مباشر عبر التطبيق', alt: true },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
                  </svg>
                </div>
                <span className="text-[11px] font-bold text-white/90">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Offers Section */}
      {activeTab === 'store' && stage === 'vendors' && offers.length > 0 && !loading && (
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-red-600 flex items-center justify-center shadow-sm">
                <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M17.707 9.293a1 1 0 010 1.414l-7 7a1 1 0 01-1.414 0l-7-7A.997.997 0 012 10V5a3 3 0 013-3h5c.256 0 .512.098.707.293l7 7zM5 6a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
                </svg>
              </div>
              <h2 className="font-black text-gray-900 text-base">عروض وبونصات</h2>
              <span className="px-1.5 py-0.5 bg-red-100 text-red-700 rounded-md text-[9px] font-bold">{offers.length}</span>
            </div>
            <span className="text-[10px] text-gray-500">تصفح العروض المميزة</span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
            {offers.map(offer => {
              const product = offer.product || {}
              const vendor = offer.makhkhir || {}
              const originalPrice = parseFloat(offer.marketplace_price)
              const discountPct = parseFloat(offer.discount_percent) || 0
              const effectivePrice = discountPct > 0 ? originalPrice * (1 - discountPct / 100) : originalPrice
              const imagePath = product.image_path
              return (
                <div key={offer.id}
                  className="flex-shrink-0 w-40 bg-gray-50 dark:bg-gray-700/40 rounded-xl border border-gray-100 dark:border-gray-600 p-2.5 hover:shadow-md hover:-translate-y-0.5 transition-all">
                  <div onClick={() => selectVendor(vendor)} className="cursor-pointer">
                    <div className="w-full h-20 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center mb-2 relative overflow-hidden">
                      {discountPct > 0 && (
                        <div className="absolute top-1 left-1 px-1.5 py-0.5 bg-red-600 text-white text-[8px] font-bold rounded-md shadow-sm">
                          خصم {discountPct}%
                        </div>
                      )}
                      {offer.bonus_quantity > 0 && (
                        <div className="absolute top-1 right-1 px-1.5 py-0.5 bg-success-600 text-white text-[8px] font-bold rounded-md shadow-sm">
                          بونص +{offer.bonus_quantity}
                        </div>
                      )}
                      {imagePath ? (
                        <img src={imagePath} alt={product.name} className="w-full h-full object-cover" onError={(e) => { e.target.style.display = 'none' }} />
                      ) : (
                        <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                        </svg>
                      )}
                    </div>
                    <p className="font-bold text-gray-900 text-[11px] leading-tight line-clamp-2 mb-1">{product.name || 'منتج'}</p>
                    <p className="text-[9px] text-gray-500 truncate mb-1.5">{vendor.store_name || vendor.name}</p>
                    {offer.quantity_for_sale != null && (
                      <p className="text-[8px] text-gray-400 mb-1.5">{offer.quantity_for_sale > 0 ? `متوفر: ${offer.quantity_for_sale}` : 'نفدت الكمية'}</p>
                    )}
                    <div className="flex items-center gap-1 mb-2">
                      <span className="font-black text-gray-900 text-xs">{fmtIQD(effectivePrice)}</span>
                      {discountPct > 0 && (
                        <span className="text-[8px] text-gray-400 line-through">{fmtIQD(originalPrice)}</span>
                      )}
                    </div>
                  </div>
                  <button onClick={() => handleAddToCart(offer, vendor)}
                    className="w-full py-1.5 bg-accent-600 text-white rounded-lg font-bold text-[10px] hover:bg-accent-700 transition-all active:scale-[0.97] flex items-center justify-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
                    أضف للسلة
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Store Content */}
      {activeTab === 'store' && (
      // Content with Fade Transition
      <div className={`transition-all duration-300 ${stageTransition ? 'opacity-0 translate-y-4' : 'opacity-100 translate-y-0'}`}>

      {/* Vendor Filters */}
      {stage === 'vendors' && !loading && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          {[
            { key: 'all', label: 'كل المذاخر' },
            { key: 'offers', label: 'العروض والبونص' },
            { key: 'trusted', label: 'المذاخر الموثوقة' },
          ].map(f => (
            <button key={f.key} onClick={() => setVendorFilter(f.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                vendorFilter === f.key
                  ? 'bg-accent-600 text-white border-accent-600 shadow-sm'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-accent-300 hover:text-accent-700 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-600 dark:hover:border-accent-500 dark:hover:text-accent-400'
              }`}>
              {f.label}
            </button>
          ))}
          <span className="w-px h-6 bg-gray-200 mx-1 hidden sm:block"></span>
          {[
            { key: 'default', label: 'الافتراضي' },
            { key: 'rating', label: 'الأعلى تقييماً' },
            { key: 'products', label: 'الأكثر تنوعاً' },
          ].map(f => (
            <button key={f.key} onClick={() => setVendorSort(f.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                vendorSort === f.key
                  ? 'bg-success-600 text-white border-success-600 shadow-sm'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-success-300 hover:text-success-700 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-600 dark:hover:border-success-500 dark:hover:text-success-400'
              }`}>
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1,2,3,4,5,6].map(i => (
            <div key={i} className="card overflow-hidden animate-pulse">
              <div className="h-40 bg-gradient-to-br from-gray-100 to-gray-200"></div>
              <div className="p-5 space-y-3">
                <div className="h-5 bg-gray-200 rounded-lg w-3/4"></div>
                <div className="h-3 bg-gray-100 rounded-lg w-1/2"></div>
                <div className="h-4 bg-gray-100 rounded-lg w-1/3"></div>
                <div className="h-10 bg-gray-200 rounded-xl w-full mt-4"></div>
              </div>
            </div>
          ))}
        </div>
      ) : stage === 'vendors' ? (
        <>
        {/* Vendors Grid */}
        {filteredVendors.length === 0 ? (
          <div className="card p-12 md:p-16 text-center">
            <svg className="w-16 h-16 md:w-20 md:h-20 mx-auto mb-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
            <h3 className="text-xl font-bold text-gray-900 mb-2">لا توجد مذاخر</h3>
            <p className="text-gray-500 text-sm">لا توجد مذاخر متاحة حالياً. حاول مرة أخرى لاحقاً.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredVendors.map((vendor) => (
              <div key={vendor.id}
                className="group card overflow-hidden cursor-pointer hover:shadow-elevated transition-all duration-300 hover:-translate-y-1"
                onClick={() => selectVendor(vendor)}>
                <div className="h-20 md:h-24 flex items-center justify-center relative overflow-hidden"
                  style={{ backgroundColor: vendor.store_color || '#0f2a4a' }}>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/15 via-transparent to-white/5"></div>
                  <div className="absolute inset-0 opacity-[0.08]">
                    <div className="absolute -top-10 -right-10 w-40 h-40 bg-white rounded-full"></div>
                    <div className="absolute -bottom-8 -left-8 w-32 h-32 bg-white rounded-full"></div>
                  </div>
                  <div className="absolute top-2 right-2 flex flex-col gap-1 items-end">
                    {vendor.is_trusted && (
                      <span className="badge-success !py-0.5 shadow-sm">موثوق</span>
                    )}
                    {vendor.has_active_offers && (
                      <span className="badge-warning !py-0.5 shadow-sm">عروض</span>
                    )}
                  </div>
                  <div className="w-12 h-12 md:w-14 md:h-14 rounded-xl bg-white/95 flex items-center justify-center shadow-xl transform group-hover:scale-110 transition-all duration-300 ring-2 ring-white/50">
                    <svg className="w-6 h-6 md:w-7 md:h-7" style={{ color: vendor.store_color || '#0f2a4a' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                    </svg>
                  </div>
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between mb-1">
                    <h3 className="font-bold text-gray-900 text-sm group-hover:text-accent-700 transition-colors truncate">{vendor.store_name || vendor.name}</h3>
                    <span className="badge-info !text-[9px] !px-1.5 !py-0 flex-shrink-0">{vendor.active_products_count} منتج</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-gray-500 mb-1">
                    {vendor.average_rating ? (
                      <span className="flex items-center gap-0.5 font-bold text-amber-600">
                        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
                        {vendor.average_rating}
                        <span className="text-gray-400 font-normal">({vendor.ratings_count})</span>
                      </span>
                    ) : (
                      <span className="text-gray-400">بدون تقييم</span>
                    )}
                    {vendor.delivery_minutes ? (
                      <span className="flex items-center gap-0.5 font-semibold text-gray-600 dark:text-gray-400">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        توصيل ~{vendor.delivery_minutes} د
                      </span>
                    ) : (
                      <span className="flex items-center gap-0.5 font-semibold text-gray-600 dark:text-gray-400">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        توصيل متاح
                      </span>
                    )}
                    {vendor.min_order_amount > 0 && <span className="text-amber-600 font-bold">حد أدنى {fmtIQD(vendor.min_order_amount)}</span>}
                  </div>
                  <button className="w-full py-2 bg-accent-600 text-white rounded-xl font-bold text-xs hover:bg-accent-700 transition-all active:scale-[0.98] shadow-sm">
                    تصفح المنتجات
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Recent Orders Widget */}
        {orders.length > 0 && (
          <div className="mt-6 card p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-black text-gray-900 text-base flex items-center gap-2">
                <svg className="w-4 h-4 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                طلباتك الأخيرة
              </h2>
              <button onClick={() => { setActiveTab('orders'); fetchMyOrders() }} className="text-xs font-bold text-accent-700 hover:text-accent-800">عرض الكل ←</button>
            </div>
            <div className="space-y-2">
              {orders.slice(0, 3).map(order => {
                const status = order.status || 'pending'
                return (
                  <div key={order.id} onClick={() => { setActiveTab('orders'); fetchMyOrders() }}
                    className="flex items-center justify-between p-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-bold text-gray-400 flex-shrink-0">#{order.id}</span>
                      <span className="text-xs text-gray-700 truncate">{order.drug_store?.store_name || order.drugStore?.store_name || order.drug_store?.name || order.drugStore?.name || 'المذخر'}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-xs font-bold text-gray-900">{fmtIQD(order.total_amount)}</span>
                      <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold ${orderStatusColors[status] || 'bg-gray-100 text-gray-700'}`}>
                        {orderStatusLabels[status] || status}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        </>
      ) : (
        /* Storefront */
        <div>
          {/* Vendor Offers Strip */}
          {vendorProducts.filter(l => l.discount_percent > 0 || l.bonus_quantity > 0).length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200/60 dark:border-amber-800/40 rounded-2xl p-3 mb-4">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M17.707 9.293a1 1 0 010 1.414l-7 7a1 1 0 01-1.414 0l-7-7A.997.997 0 012 10V5a3 3 0 013-3h5c.256 0 .512.098.707.293l7 7zM5 6a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
                </svg>
                <span className="font-bold text-gray-800 text-xs">عروض وبونصات هذا المذخر</span>
                <span className="px-1.5 py-0.5 bg-red-100 text-red-700 rounded-md text-[9px] font-bold">{vendorProducts.filter(l => l.discount_percent > 0 || l.bonus_quantity > 0).length}</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
                {vendorProducts.filter(l => l.discount_percent > 0 || l.bonus_quantity > 0).slice(0, 8).map(listing => {
                  const p = listing.product || {}
                  const op = parseFloat(listing.marketplace_price)
                  const dp = parseFloat(listing.discount_percent) || 0
                  const ep = dp > 0 ? op * (1 - dp / 100) : op
                  return (
                    <div key={listing.id} onClick={() => {
                      const el = document.getElementById(`product-${listing.id}`)
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }}
                      className="flex-shrink-0 flex items-center gap-2 bg-white border border-red-100 rounded-xl px-2.5 py-1.5 cursor-pointer hover:shadow-sm hover:border-red-200 transition-all">
                      <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-900/40 flex items-center justify-center">
                        <svg className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                        </svg>
                      </div>
                      <div>
                        <p className="font-bold text-gray-900 text-[10px] leading-tight max-w-[80px] truncate">{p.name || 'منتج'}</p>
                        <div className="flex items-center gap-1">
                          <span className="font-black text-gray-900 text-[10px]">{fmtIQD(ep)}</span>
                          {dp > 0 && <span className="text-[7px] text-gray-400 line-through">{fmtIQD(op)}</span>}
                          {listing.bonus_quantity > 0 && (
                            <span className="text-[8px] text-emerald-600 font-bold">+{listing.bonus_quantity}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Vendor Header */}
          <div className="flex items-center gap-3 mb-4">
            <button onClick={backToVendors}
              className="flex items-center justify-center w-9 h-9 bg-white border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 hover:shadow-sm transition-all flex-shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm"
              style={{ backgroundColor: selectedVendor?.store_color || '#0f2a4a' }}>
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-black text-gray-900 text-base truncate flex items-center gap-1.5">
                {selectedVendor?.store_name || selectedVendor?.name}
                {selectedVendor?.is_trusted && (
                  <span className="badge-success !py-0">موثوق</span>
                )}
              </h2>
              <p className="text-[10px] text-gray-500 flex items-center gap-1">
                {selectedVendor?.average_rating && (
                  <span className="text-amber-600 font-bold flex items-center gap-0.5">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
                    {selectedVendor.average_rating} ({selectedVendor.ratings_count}) •
                  </span>
                )}
                {vendorProducts.length} منتج
                {selectedVendor?.delivery_minutes ? ` • توصيل ~${selectedVendor.delivery_minutes} د` : ''}
              </p>
            </div>
            {selectedVendor?.min_order_amount > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 border border-amber-200/60 rounded-xl">
                <svg className="w-3 h-3 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="text-[10px] text-amber-800 font-bold">حد أدنى {fmtIQD(selectedVendor.min_order_amount)}</span>
              </div>
            )}
          </div>

          {/* Filters */}
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            <button onClick={() => setShowOffersOnly(true)}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all inline-flex items-center gap-1.5 ${
                showOffersOnly
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-white border border-gray-200 text-gray-600 hover:border-red-200 hover:bg-red-50/30 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-600'
              }`}>
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M17.707 9.293a1 1 0 010 1.414l-7 7a1 1 0 01-1.414 0l-7-7A.997.997 0 012 10V5a3 3 0 013-3h5c.256 0 .512.098.707.293l7 7zM5 6a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
              </svg>
              العروض
              {discountedCount > 0 && (
                <span className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                  showOffersOnly ? 'bg-white/20 text-white' : 'bg-red-100 text-red-600'
                }`}>{discountedCount}</span>
              )}
            </button>
            <select value={sortBy} onChange={e => setSortBy(e.target.value)}
              className="select !py-1.5 !text-xs !font-bold !rounded-xl">
              <option value="default">ترتيب</option>
              <option value="price-asc">السعر: الأقل</option>
              <option value="price-desc">السعر: الأعلى</option>
              <option value="name">الاسم</option>
            </select>
            <div className="flex items-center gap-0.5 bg-white border border-gray-200 dark:bg-gray-800 dark:border-gray-600 rounded-xl px-2 py-1.5">
              <span className="text-[10px] font-bold text-gray-500">د.ع</span>
              <input type="number" placeholder="من" value={priceRange.min} onChange={e => setPriceRange(p => ({ ...p, min: e.target.value }))}
                className="w-10 text-[10px] text-gray-900 bg-transparent focus:outline-none [appearance:textfield]" min="0" />
              <span className="text-gray-300 text-[10px]">-</span>
              <input type="number" placeholder="الى" value={priceRange.max} onChange={e => setPriceRange(p => ({ ...p, max: e.target.value }))}
                className="w-10 text-[10px] text-gray-900 bg-transparent focus:outline-none [appearance:textfield]" min="0" />
            </div>
            {hasFilters && (
              <button onClick={clearFilters}
                className="px-2.5 py-1.5 text-[10px] font-bold text-rose-600 hover:text-white bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-500 transition-all">
                مسح الكل
              </button>
            )}
            <span className="text-[10px] text-gray-500 font-medium mr-auto">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'نتيجة' : 'نتائج'}
            </span>
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="card p-12 md:p-16 text-center">
              <div className="w-20 h-20 md:w-24 md:h-24 mx-auto mb-5 rounded-3xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                <svg className="w-10 h-10 md:w-12 md:h-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                </svg>
              </div>
              <h3 className="text-lg md:text-xl font-bold text-gray-900 mb-2">
                {showOffersOnly ? 'لا توجد عروض حالياً' : search || priceRange.min || priceRange.max ? 'لا توجد نتائج للبحث' : 'لا توجد منتجات'}
              </h3>
              <p className="text-gray-500 text-sm max-w-md mx-auto">
                {showOffersOnly ? 'لا توجد منتجات مخفضة حالياً. عدّل الفلتر لرؤية كل المنتجات.' :
                 search || priceRange.min || priceRange.max ? 'حاول تغيير كلمة البحث أو مدى السعر.' :
                 'هذا المذخر لا يملك منتجات متاحة حالياً.'}
              </p>
              {(search || priceRange.min || priceRange.max) && (
                <button onClick={clearFilters}
                  className="btn btn-primary btn-md mt-5">
                  إعادة تعيين الفلتر
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {filteredProducts.map((listing) => {
                const product = listing.product || {}
                const imagePath = product.image_path || null
                const originalPrice = parseFloat(listing.marketplace_price)
                const hasDiscount = listing.discount_percent > 0
                const discountPct = parseFloat(listing.discount_percent) || 0
                const effectivePrice = hasDiscount ? originalPrice * (1 - discountPct / 100) : originalPrice
                return (
                  <div key={listing.id} id={`product-${listing.id}`}
                    className="group card overflow-hidden flex flex-col hover:shadow-elevated hover:-translate-y-0.5 transition-all duration-200">
                    <div className="h-28 sm:h-32 bg-gray-50 dark:bg-gray-700/40 flex items-center justify-center overflow-hidden relative">
                      {imagePath ? (
                        <img src={imagePath} alt={product.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : (
                        <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                          <svg className="w-5 h-5 sm:w-6 sm:h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                          </svg>
                        </div>
                      )}
                      <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                        {hasDiscount && (
                          <div className="px-1.5 py-0.5 bg-red-600 text-white text-[8px] font-bold rounded-md shadow-sm">
                            عرض -{discountPct}%
                          </div>
                        )}
                        {listing.bonus_quantity > 0 && (
                          <div className="px-1.5 py-0.5 bg-emerald-600 text-white text-[8px] font-bold rounded-md shadow-sm">
                            بونص +{listing.bonus_quantity}
                          </div>
                        )}
                      </div>
                      {listing.quantity_for_sale <= 5 && listing.quantity_for_sale > 0 && (
                        <div className="absolute bottom-1.5 right-1.5">
                          <span className="px-1.5 py-0.5 bg-amber-100/90 dark:bg-amber-900/80 backdrop-blur text-amber-700 dark:text-amber-300 text-[7px] font-bold rounded-md border border-amber-200/50">
                            منخفض المخزون: {listing.quantity_for_sale}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 sm:p-3 flex flex-col flex-1">
                      <div className="flex items-center justify-between mb-0.5">
                        <h3 className="font-bold text-gray-900 text-[11px] sm:text-xs leading-tight line-clamp-2 group-hover:text-accent-700 transition-colors">{product.name || 'منتج'}</h3>
                        {listing.quantity_for_sale != null && listing.quantity_for_sale > 5 && (
                          <span className="badge-success !text-[7px] !px-1 flex-shrink-0">متوفر</span>
                        )}
                      </div>
                      <div className="flex items-end justify-between mt-auto">
                        <div>
                          <div className="flex items-center gap-1">
                          <span className={`font-black tracking-tight ${hasDiscount ? 'text-sm sm:text-base text-red-600' : 'text-sm sm:text-base text-gray-900'}`}>
                              {fmtIQD(effectivePrice)}
                            </span>
                            {hasDiscount && (
                              <span className="text-[8px] text-gray-400 line-through font-medium">{fmtIQD(originalPrice)}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button onClick={() => handleAddToCart(listing)}
                        className={`w-full mt-1.5 py-1.5 rounded-lg font-bold text-[10px] sm:text-xs transition-all duration-150 ${
                          addedAnimation === listing.id
                            ? 'bg-success-600 text-white scale-[0.97] shadow-sm'
                            : 'bg-accent-600 text-white hover:bg-accent-700 active:scale-[0.97]'
                        }`}>
                        {addedAnimation === listing.id ? (
                          <span className="flex items-center justify-center gap-1">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            تم
                          </span>
                        ) : (
                          <span className="flex items-center justify-center gap-1.5">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                            </svg>
                            أضف
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
      </div>
      )}

      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {ordersLoading ? (
            <div className="space-y-4">
              {[1,2,3].map(i => (
                <div key={i} className="card p-5 animate-pulse">
                  <div className="h-5 bg-gray-200 rounded-lg w-1/3 mb-3"></div>
                  <div className="h-3 bg-gray-100 rounded-lg w-1/2 mb-2"></div>
                  <div className="h-3 bg-gray-100 rounded-lg w-2/3"></div>
                </div>
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="card p-12 md:p-16 text-center">
              <div className="w-20 h-20 mx-auto mb-5 rounded-3xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">لا توجد طلبات</h3>
              <p className="text-gray-500 text-sm">لم تقم بشراء أي منتجات بعد من المتجر</p>
            </div>
          ) : (
            orders.map(order => {
              const status = order.status || 'pending'
              const currentStep = orderStatusSteps.indexOf(status)
              return (
                <div key={order.id} className="card overflow-hidden">
                  <div className="p-4 md:p-5">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] md:text-xs font-bold ${orderStatusColors[status] || 'bg-gray-100 text-gray-700'}`}>
                          {orderStatusLabels[status] || status}
                        </span>
                        <span className="text-xs text-gray-400 font-medium">#{order.id}</span>
                      </div>
                      <span className="text-xs text-gray-500">{new Date(order.created_at).toLocaleDateString('ar-IQ', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                    </div>

                    {currentStep >= 0 && (
                      <div className="flex items-center gap-1 mb-4 px-1">
                        {orderStatusSteps.map((step, idx) => (
                          <div key={step} className="flex-1 flex items-center">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shadow-sm ${
                              idx <= currentStep ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-400'
                            }`}>
                              {idx <= currentStep ? (
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                </svg>
                              ) : idx + 1}
                            </div>
                            {idx < orderStatusSteps.length - 1 && (
                              <div className={`flex-1 h-0.5 mx-1 rounded-full ${idx < currentStep ? 'bg-emerald-500' : 'bg-gray-200'}`}></div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2 mb-3">
                      {(order.items || []).slice(0, expandedOrder === order.id ? undefined : 2).map(item => {
                        const itemName = item.product?.name || item.name || 'منتج'
                        const existingRating = myRatings[item.listing_id]
                        return (
                          <div key={item.id} className="flex items-center gap-3 p-2.5 bg-gray-50 rounded-xl">
                            <div className="w-8 h-8 rounded-lg bg-accent-100 flex items-center justify-center flex-shrink-0">
                              <svg className="w-4 h-4 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                              </svg>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-gray-900 text-sm truncate">{itemName}</p>
                              <p className="text-[10px] text-gray-500">{item.quantity} × {fmtIQD(item.price)}</p>
                            </div>
                            <div className="text-left">
                              <span className="font-black text-gray-900 text-sm">{fmtIQD(item.quantity * item.price)}</span>
                            </div>
                            {(status === 'completed' || status === 'delivered') && item.listing_id && (
                              <button onClick={() => existingRating ? null : setRatingModal({ listing_id: item.listing_id, product_id: item.product_id, name: itemName })}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all flex-shrink-0 ${
                                  existingRating
                                    ? 'badge-success !rounded-lg'
                                    : 'btn-primary btn-sm'
                                }`}>
                                {existingRating ? `${existingRating.rating}★` : 'قيم'}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {(order.items || []).length > 2 && (
                      <button onClick={() => setExpandedOrder(expandedOrder === order.id ? null : order.id)}
                        className="text-xs text-accent-600 font-bold hover:text-accent-700 mb-3 block">
                        {expandedOrder === order.id ? 'عرض أقل' : `عرض الكل (${order.items.length})`}
                      </button>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                      <span className="text-xs text-gray-500 font-medium">الإجمالي</span>
                      <span className="font-black text-gray-900">{fmtIQD(order.total_amount)}</span>
                    </div>

                    {/* Delivery Tracking */}
                    {order.delivery && (
                      <div className="mt-3 pt-3 border-t border-gray-100">
                        <div className="flex items-center gap-1.5 mb-2">
                          <svg className="w-3.5 h-3.5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <span className="font-bold text-gray-700 text-xs">حالة التوصيل</span>
                          <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold ${
                            order.delivery.status === 'delivered' ? 'bg-emerald-100 text-emerald-800' :
                            order.delivery.status === 'received' ? 'bg-orange-100 text-orange-800' :
                            order.delivery.status === 'accepted' ? 'bg-blue-100 text-blue-800' :
                            order.delivery.status === 'assigned' ? 'bg-blue-100 text-blue-800' :
                            order.delivery.status === 'declined' ? 'bg-red-100 text-red-800' :
                            'bg-amber-100 text-amber-800'
                          }`}>
                            {order.delivery.status === 'delivered' ? 'تم التوصيل' :
                             order.delivery.status === 'received' ? 'قيد التوصيل — تابع المندوب على الخريطة' :
                             order.delivery.status === 'accepted' ? 'قبل المندوب التوصيلة' :
                             order.delivery.status === 'assigned' ? 'تم التعيين' :
                             order.delivery.status === 'declined' ? 'رفض المندوب — جارٍ إعادة التعيين' :
                             order.delivery.status === 'pending' ? 'قيد الانتظار' : order.delivery.status}
                          </span>
                        </div>
                        {order.delivery.driver_name && (
                          <div className="flex items-center gap-2 text-[11px] text-gray-600 bg-accent-50/50 rounded-lg p-2 mb-1.5">
                            <div className="w-6 h-6 rounded-full bg-accent-100 flex items-center justify-center flex-shrink-0">
                              <svg className="w-3 h-3 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                              </svg>
                            </div>
                            <span className="font-bold text-gray-700">{order.delivery.driver_name}</span>
                            {order.delivery.driver_phone && (
                              <a href={`tel:${order.delivery.driver_phone}`} className="text-accent-600 hover:text-accent-800 font-bold">
                                {order.delivery.driver_phone}
                              </a>
                            )}
                          </div>
                        )}
                        {order.customer_coords && (
                          <a href={`https://www.google.com/maps?q=${encodeURIComponent(order.customer_coords)}`} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-[11px] text-accent-700 font-bold hover:text-accent-800 bg-accent-50 rounded-lg p-2 mb-1.5 transition-all">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            موقع الصيدلية الحالي (أُرسل مع الطلب)
                          </a>
                        )}
                        {order.delivery.status === 'received' && liveTrack[order.id] && (
                          <div className="mb-1.5">
                            <LiveTrackMap
                              orderId={order.id}
                              point={liveTrack[order.id]}
                              name={order.delivery.driver_name}
                            />
                            <p className="text-[9px] text-gray-400 mt-1">
                              تحديث مباشر — آخر تحديث: {liveTrack[order.id].updated_at ? new Date(liveTrack[order.id].updated_at).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''}
                            </p>
                          </div>
                        )}
                        {(order.delivery.location_lat && order.delivery.location_lng) && order.delivery.status === 'received' && (
                          <a href={`https://www.google.com/maps?q=${order.delivery.location_lat},${order.delivery.location_lng}`} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-[11px] text-emerald-600 font-bold hover:text-emerald-700 bg-emerald-50 rounded-lg p-2 transition-all">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            عرض موقع التوصيل على الخريطة
                            <svg className="w-3 h-3 mr-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                          </a>
                        )}
                        {order.delivery.status === 'received' && order.delivery.location_updated_at && (
                          <p className="text-[9px] text-gray-400 mt-1">آخر تحديث: {new Date(order.delivery.location_updated_at).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}</p>
                        )}
                      </div>
                    )}

                    {status === 'completed' && order.drug_store_id && (
                      <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-xs text-gray-500 font-medium">تقييمك لهذا المذخر</span>
                        {myOrderRatings[order.id] ? (
                          <span className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                            {myOrderRatings[order.id].rating}★ تم التقييم
                          </span>
                        ) : (
                          <button onClick={() => {
                            const ds = order.drugStore || order.drug_store || {}
                            setOrderRatingModal({ order_id: order.id, vendor_name: ds.store_name || ds.name || 'المذخر' })
                          }}
                            className="btn btn-primary btn-sm">
                            قيّم المذخر
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Support Tab */}
      {activeTab === 'support' && (
        <div className="space-y-5">
          <div className="card p-5 md:p-6">
            <h3 className="font-black text-gray-900 text-lg mb-4 flex items-center gap-2">
              <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
              تواصل مع الدعم
            </h3>
            {supportSuccess && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 mb-4 text-emerald-800 text-sm font-bold flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                تم إرسال رسالتك، سيقوم الدعم بالرد قريباً
              </div>
            )}
            <div className="space-y-3">
              <input type="text" value={supportSubject} onChange={e => setSupportSubject(e.target.value)}
                placeholder="عنوان الرسالة"
                className="input" />
              <textarea value={supportMessage} onChange={e => setSupportMessage(e.target.value)}
                placeholder="اكتب رسالتك هنا..."
                rows={4}
                className="input resize-none" />
              <button onClick={submitSupport} disabled={supportLoading || !supportSubject.trim() || !supportMessage.trim()}
                className={`w-full py-3 rounded-xl font-bold text-sm transition-all ${
                  supportLoading || !supportSubject.trim() || !supportMessage.trim()
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : 'btn-primary btn-lg w-full'
                }`}>
                {supportLoading ? 'جاري الإرسال...' : 'إرسال الرسالة'}
              </button>
            </div>
          </div>

          {supportMsgs.length > 0 && (
            <div className="bg-white border border-gray-200/70 rounded-2xl p-5 md:p-6 shadow-sm">
              <h3 className="font-black text-gray-900 text-lg mb-4 flex items-center gap-2">
                <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
                رسائلك السابقة
              </h3>
              <div className="space-y-3">
                {supportMsgs.map(msg => (
                  <div key={msg.id} className="p-3.5 bg-gray-50 rounded-xl border border-gray-100">
                    <div className="flex items-center justify-between mb-1.5">
                      <h4 className="font-bold text-gray-900 text-sm">{msg.subject}</h4>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        msg.status === 'open' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                      }`}>{msg.status === 'open' ? 'قيد الانتظار' : 'تم الرد'}</span>
                    </div>
                    <p className="text-xs text-gray-600 mb-2">{msg.message}</p>
                    {msg.reply && (
                      <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 mt-2">
                        <p className="text-[10px] text-emerald-700 font-bold mb-1">رد الدعم:</p>
                        <p className="text-xs text-gray-700">{msg.reply}</p>
                      </div>
                    )}
                    <p className="text-[10px] text-gray-400 mt-1.5">{new Date(msg.created_at).toLocaleDateString('ar-IQ', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Scanner Modal */}
      {showScanner && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => { stopScanner(); setShowScanner(false); setScanning(false); setScanError(''); setScanMode(null); setPackageImage(null) }}>
          <div className={`${scanMode === 'camera-live' ? 'bg-black rounded-3xl shadow-2xl w-full max-w-lg' : 'bg-white rounded-3xl shadow-2xl w-full max-w-sm'} ${scanMode === 'camera-live' ? '' : 'p-6'}`} onClick={e => e.stopPropagation()}>

            {/* Camera Live View */}
            {scanMode === 'camera-live' && (
              <div className="relative rounded-3xl overflow-hidden bg-black">
                <video ref={videoRef} autoPlay playsInline muted
                  className="w-full object-cover" style={{ maxHeight: '420px', minHeight: '320px' }} />
                <div className="absolute inset-0 border-[3px] border-amber-400/50 rounded-3xl pointer-events-none"></div>
                <div className="absolute inset-[10%] border-2 border-dashed border-white/30 rounded-2xl pointer-events-none"></div>
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 bg-black/50 backdrop-blur-md rounded-lg px-2.5 py-1">
                    <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                    <span className="text-white/90 text-[10px] font-bold">وجّه الباركود نحو الإطار</span>
                  </div>
                  <button onClick={() => { stopScanner(); setScanMode(null) }}
                    className="bg-black/50 backdrop-blur-md text-white/80 rounded-lg p-1.5 hover:bg-black/70 transition-all">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2">
                  <button onClick={captureAndDecode} disabled={scanning}
                    className={`px-6 py-3 rounded-2xl font-bold text-sm shadow-2xl transition-all ${
                      scanning
                        ? 'bg-gray-400 text-white cursor-not-allowed'
                        : 'bg-white text-gray-900 hover:bg-amber-50 active:scale-95'
                    }`}>
                    {scanning ? (
                      <span className="flex items-center gap-2">
                        <div className="w-4 h-4 border-2 border-gray-400 border-t-gray-600 rounded-full animate-spin"></div>
                        جاري المسح...
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        التقط الصورة
                      </span>
                    )}
                  </button>
                  <button onClick={() => { stopScanner(); setScanMode('manual') }}
                    className="px-3 py-3 bg-black/40 backdrop-blur-md text-white/80 rounded-2xl font-bold text-xs hover:bg-black/60 transition-all border border-white/10">
                    يدوي
                  </button>
                </div>
                {!streamRef.current && !scanning && !scanError && (
                  <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-10 h-10 border-3 border-amber-300 border-t-amber-500 rounded-full animate-spin"></div>
                      <p className="text-white text-sm font-bold">تشغيل الكاميرا...</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Initial / Menu view */}
            {!scanMode && (
              <div>
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-9 h-9 rounded-xl bg-accent-600 flex items-center justify-center shadow-md">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-black text-gray-900 text-base">بحث بالصورة</h3>
                    <p className="text-xs text-gray-500">اختر طريقة البحث عن الدواء</p>
                  </div>
                  <button onClick={() => { stopScanner(); setShowScanner(false); setScanning(false); setScanError(''); setScanMode(null) }}
                    className="p-2 mr-auto hover:bg-gray-100 rounded-xl transition-all text-gray-400 hover:text-gray-900">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <div className="space-y-3">
                  <button onClick={startCamera}
                    className="flex items-center gap-3 p-4 w-full bg-accent-50 dark:bg-accent-900/30 rounded-xl border border-accent-200 dark:border-accent-800 cursor-pointer hover:bg-accent-100 hover:border-accent-300 transition-all text-right">
                    <div className="w-10 h-10 rounded-xl bg-accent-600 flex items-center justify-center shadow-sm">
                      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 text-sm">تصوير الباركود مباشرة</p>
                      <p className="text-[10px] text-gray-500">افتح الكاميرا لمسح باركود الدواء تلقائياً</p>
                    </div>
                    <svg className="w-4 h-4 text-accent-600 mr-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <label className="flex items-center gap-3 p-4 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 cursor-pointer hover:bg-accent-50 hover:border-accent-200 transition-all">
                    <input type="file" accept="image/*" onChange={e => { if (e.target.files?.[0]) handleImageScan(e.target.files[0]) }}
                      className="hidden" />
                    <div className="w-10 h-10 rounded-xl bg-success-100 flex items-center justify-center">
                      <svg className="w-5 h-5 text-success-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 text-sm">صورة العلبة</p>
                      <p className="text-[10px] text-gray-500">اختر صورة علبة الدواء من المعرض</p>
                    </div>
                    <svg className="w-4 h-4 text-gray-400 mr-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </label>
                  <button onClick={() => setScanMode('manual')}
                    className="flex items-center gap-3 p-4 w-full bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 cursor-pointer hover:bg-accent-50 hover:border-accent-200 transition-all text-right">
                    <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center border border-gray-200 dark:border-gray-600">
                      <svg className="w-5 h-5 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 text-sm">إدخال الباركود يدوياً</p>
                      <p className="text-[10px] text-gray-500">اكتب رقم الباركود المطبوع على العلبة</p>
                    </div>
                    <svg className="w-4 h-4 text-gray-400 mr-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </div>
            )}

            {/* Manual entry */}
            {scanMode === 'manual' && (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                    <svg className="w-4 h-4 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
                    </svg>
                  </div>
                  <h4 className="font-bold text-gray-900 text-sm">إدخال الباركود يدوياً</h4>
                  <button onClick={() => setScanMode(null)}
                    className="text-xs text-accent-600 font-bold mr-auto hover:text-accent-700">رجوع</button>
                </div>
                <div className="flex gap-2">
                  <input type="text" value={manualBarcode} onChange={e => setManualBarcode(e.target.value)}
                    placeholder="أدخل رقم الباركود"
                    className="input flex-1"
                    onKeyDown={e => { if (e.key === 'Enter') handleManualBarcodeSearch() }} />
                  <button onClick={handleManualBarcodeSearch} disabled={scanning || !manualBarcode.trim()}
                    className={`px-4 py-3 rounded-xl font-bold text-sm transition-all ${
                      scanning || !manualBarcode.trim()
                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                        : 'btn-primary'
                    }`}>
                    {scanning ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                    ) : 'بحث'}
                  </button>
                </div>
              </div>
            )}

            {/* Processing image */}
            {scanMode === 'processing' && (
              <div className="text-center py-10">
                <div className="flex flex-col items-center gap-4">
                  <div className="w-14 h-14 border-4 border-accent-200 dark:border-accent-800 border-t-accent-500 rounded-full animate-spin"></div>
                  <p className="text-sm text-gray-600 font-bold">جاري فحص الصورة...</p>
                  <p className="text-xs text-gray-400">البحث عن باركود في الصورة</p>
                </div>
              </div>
            )}

            {/* Package photo result */}
            {scanMode === 'package-result' && (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-success-100 flex items-center justify-center">
                    <svg className="w-4 h-4 text-success-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="font-bold text-gray-900 text-sm">صورة العلبة</h4>
                    <p className="text-[10px] text-gray-500">تم استخراج النص من الصورة</p>
                  </div>
                </div>
                {packageImage && (
                  <div className="mb-3 rounded-xl overflow-hidden border border-gray-200">
                    <img src={packageImage} alt="العلبة" className="w-full h-32 object-contain bg-gray-50" />
                  </div>
                )}
                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl mb-3">
                  <p className="text-xs text-amber-800 dark:text-amber-300 font-bold flex items-center gap-1.5">
                    <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    صحّح اسم الدواء ثم اضغط بحث:
                  </p>
                </div>
                <div className="flex gap-2">
                  <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                    placeholder="اسم الدواء..."
                    className="input flex-1"
                    onKeyDown={e => { if (e.key === 'Enter') { stopScanner(); setShowScanner(false); setScanMode(null); setPackageImage(null) } }} />
                  <button onClick={() => { stopScanner(); setShowScanner(false); setScanMode(null); setPackageImage(null) }}
                    className="btn btn-primary">
                    بحث
                  </button>
                </div>
                <button onClick={() => setScanMode(null)}
                  className="mt-3 text-xs text-accent-600 font-bold hover:text-accent-700 block">
                  رجوع
                </button>
              </div>
            )}

            {/* Error message */}
            {scanError && scanMode !== 'camera-live' && scanMode !== 'package-result' && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2">
                <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-xs text-red-700 font-medium">{scanError}</p>
              </div>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowSettings(false)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 md:p-8" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-accent-600 flex items-center justify-center shadow-md">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div>
                <h3 className="font-black text-gray-900 text-lg">الإعدادات</h3>
                <p className="text-sm text-gray-500">إدارة معلومات الطلب الافتراضية</p>
              </div>
              <button onClick={() => setShowSettings(false)}
                className="p-2 mr-auto hover:bg-gray-100 rounded-xl transition-all text-gray-400 hover:text-gray-900">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                  رقم الهاتف الافتراضي
                </label>
                <input type="text" value={settingsPhone} onChange={e => setSettingsPhone(e.target.value)}
                  placeholder="أدخل رقم الهاتف"
                  className="input" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  الموقع الافتراضي
                </label>
                <input type="text" value={settingsLocation} onChange={e => setSettingsLocation(e.target.value)}
                  placeholder="أدخل الموقع أو العنوان"
                  className="input" />
              </div>
            </div>
            <div className="flex gap-2.5 mt-6">
              <button onClick={() => setShowSettings(false)}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm hover:bg-gray-200 transition-all">
                إلغاء
              </button>
              <button onClick={saveSettings}
                className="flex-1 py-3 btn-primary rounded-xl font-bold text-sm transition-all">
                حفظ الإعدادات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {ratingModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => { setRatingModal(null); setRatingValue(0); setRatingReview('') }}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 md:p-8" onClick={e => e.stopPropagation()}>
            <h3 className="font-black text-gray-900 text-lg mb-1">تقييم المنتج</h3>
            <p className="text-sm text-gray-500 mb-5">{ratingModal.name}</p>
            <div className="flex justify-center mb-5">
              <StarRating value={ratingValue} onChange={setRatingValue} size="lg" />
            </div>
            {ratingValue > 0 && (
              <textarea value={ratingReview} onChange={e => setRatingReview(e.target.value)}
                placeholder="أضف تعليقاً (اختياري)..."
                rows={3}
                className="w-full p-3 text-sm border border-gray-200 rounded-xl bg-white text-gray-900 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20 transition-all resize-none mb-4" />
            )}
            <div className="flex gap-2.5">
              <button onClick={() => { setRatingModal(null); setRatingValue(0); setRatingReview('') }}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm hover:bg-gray-200 transition-all">
                إلغاء
              </button>
              <button onClick={submitRating} disabled={ratingValue === 0}
                className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all ${
                  ratingValue === 0
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : 'btn-primary !py-3'
                }`}>
                إرسال التقييم
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order/Vendor Rating Modal */}
      {orderRatingModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => { setOrderRatingModal(null); setOrderRatingValue(0); setOrderRatingReview('') }}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 md:p-8" onClick={e => e.stopPropagation()}>
            <h3 className="font-black text-gray-900 text-lg mb-1">قيّم المذخر</h3>
            <p className="text-sm text-gray-500 mb-5">{orderRatingModal.vendor_name}</p>
            <div className="flex justify-center mb-5">
              <StarRating value={orderRatingValue} onChange={setOrderRatingValue} size="lg" />
            </div>
            {orderRatingValue > 0 && (
              <textarea value={orderRatingReview} onChange={e => setOrderRatingReview(e.target.value)}
                placeholder="أضف تعليقاً (اختياري)..."
                rows={3}
                className="w-full p-3 text-sm border border-gray-200 rounded-xl bg-white text-gray-900 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20 transition-all resize-none mb-4" />
            )}
            <div className="flex gap-2.5">
              <button onClick={() => { setOrderRatingModal(null); setOrderRatingValue(0); setOrderRatingReview('') }}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm hover:bg-gray-200 transition-all">
                إلغاء
              </button>
              <button onClick={submitOrderRating} disabled={orderRatingValue === 0}
                className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all ${
                  orderRatingValue === 0
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : 'btn-primary !py-3'
                }`}>
                إرسال التقييم
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Cart Button (mobile) */}
      {cart.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 md:hidden">
          <button onClick={() => setShowCart(true)}
            className="flex items-center gap-3 px-6 py-3.5 bg-accent-600 text-white rounded-2xl shadow-elevated font-black hover:bg-accent-700 transition-all active:scale-[0.98]">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <span>السلة ({cart.length})</span>
            <span className="text-lg">{fmtIQD(cartTotal)}</span>
          </button>
        </div>
      )}

      {/* Cart Modal */}
      {showCart && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowCart(false)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden border border-white/20" onClick={e => e.stopPropagation()}>
            <div className="p-5 md:p-6 border-b border-gray-100 flex justify-between items-center sticky top-0 bg-white/95 backdrop-blur-md z-10">
              <h3 className="text-xl md:text-2xl font-black text-gray-900 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-accent-600 flex items-center justify-center shadow-md">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                السلة ({cart.length})
              </h3>
              <button onClick={() => setShowCart(false)}
                className="p-2 hover:bg-gray-100 rounded-xl transition-all text-gray-400 hover:text-gray-900">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-5 md:p-6 overflow-y-auto max-h-[55vh]">
              {cart.length === 0 ? (
                <div className="text-center py-12 md:py-16">
                  <div className="w-16 h-16 md:w-20 md:h-20 mx-auto mb-4 rounded-3xl bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center">
                    <svg className="w-8 h-8 md:w-10 md:h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                  </div>
                  <p className="font-bold text-gray-900 text-lg">السلة فارغة</p>
                  <p className="text-gray-400 text-sm">أضف منتجات للبدء بالتسوق</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cart[0]?.vendor_name && (
                    <div className="flex items-center gap-2 px-1 pb-1 text-xs text-gray-500">
                      <svg className="w-3.5 h-3.5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5" />
                      </svg>
                      طلبك من <span className="font-bold text-gray-800">{cart[0].vendor_name}</span> — الطلب الواحد يكون من مذخر واحد فقط
                    </div>
                  )}
                  {cart.map(item => (
                    <div key={item.id} className="flex items-center gap-3 p-3 md:p-4 bg-gradient-to-l from-gray-50 to-white border border-gray-100 rounded-2xl hover:shadow-md hover:border-gray-200 transition-all group/item">
                      <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-accent-100 flex items-center justify-center flex-shrink-0 shadow-sm">
                        {item.image ? (
                          <img src={item.image} alt="" className="w-full h-full object-cover rounded-xl" />
                        ) : (
                          <svg className="w-5 h-5 md:w-7 md:h-7 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                          </svg>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-gray-900 text-sm md:text-base truncate group-hover/item:text-accent-700 transition-colors">{item.name}</h4>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-[10px] md:text-xs text-gray-500">
                            {fmtIQD(item.price)}
                            {item.original_price && <span className="line-through text-gray-300 mr-1">{fmtIQD(item.original_price)}</span>}
                          </p>
                          {item.bonus_quantity > 0 && (
                            <span className="px-1.5 py-0.5 bg-success-50 text-success-700 rounded text-[9px] font-bold">بونص +{item.bonus_quantity}/قطعة</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => updateCartQty(item.id, item.qty - 1)}
                          className="w-7 h-7 md:w-8 md:h-8 bg-gray-100 rounded-lg text-gray-600 font-bold text-sm hover:bg-gray-200 hover:shadow-sm transition-all">-</button>
                        <span className="font-bold text-gray-900 w-5 text-center text-sm">{item.qty}</span>
                        <button onClick={() => updateCartQty(item.id, item.qty + 1)}
                          className="w-7 h-7 md:w-8 md:h-8 bg-gray-100 rounded-lg text-gray-600 font-bold text-sm hover:bg-gray-200 hover:shadow-sm transition-all">+</button>
                      </div>
                      <div className="text-left min-w-[60px]">
                        <span className="font-black text-gray-900 text-sm md:text-base">{fmtIQD(item.price * item.qty)}</span>
                      </div>
                      <button onClick={() => removeFromCart(item.id)}
                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all opacity-0 group-hover/item:opacity-100">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 md:p-6 border-t border-gray-100 bg-gradient-to-t from-gray-50 to-white">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                  <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
                      <svg className="w-3.5 h-3.5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                      رقم الهاتف
                    </label>
                    <input type="text" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)}
                      placeholder="أدخل رقم الهاتف"
                      className="input" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
                      <svg className="w-3.5 h-3.5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      الموقع
                    </label>
                    <input type="text" value={customerLocation} onChange={e => setCustomerLocation(e.target.value)}
                      placeholder="أدخل الموقع أو العنوان"
                      className="input" />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 mb-4 p-3 bg-accent-50/70 border border-accent-200 rounded-xl cursor-pointer select-none hover:bg-accent-50 transition-all">
                  <input
                    type="checkbox"
                    checked={sendLiveLocation}
                    onChange={(e) => toggleLiveLocation(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-accent-600 flex-shrink-0"
                  />
                  <span className="text-sm">
                    <span className="font-bold text-accent-800 flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      أرسل موقعي الحالي مع الطلب (اختياري)
                    </span>
                    <span className="text-xs text-accent-600/80 block mt-0.5">يُرسل إحداثياتك الحالية بجانب العنوان المكتوب ليعرفها المذخر والمجهز</span>
                    {sendLiveLocation && liveCoords && (
                      <span className="text-xs font-bold text-emerald-700 block mt-1">✓ تم تحديد الموقع: {liveCoords}</span>
                    )}
                    {locationBusy && (
                      <span className="text-xs text-accent-600 block mt-1">جاري تحديد الموقع...</span>
                    )}
                    {locationError && (
                      <span className="text-xs text-red-600 block mt-1">{locationError}</span>
                    )}
                  </span>
                </label>

                <div className="flex items-center justify-between mb-2 px-1 text-xs text-gray-500">
                  <span>عدد المنتجات</span>
                  <span className="font-bold text-gray-700">{cart.reduce((s, i) => s + i.qty, 0)}</span>
                </div>
                {cart.some(i => i.original_price) && (
                  <div className="flex items-center justify-between mb-2 px-1 text-xs text-emerald-600">
                    <span>إجمالي التوفير من الخصومات</span>
                    <span className="font-bold">-{fmtIQD(cart.reduce((s, i) => s + ((i.original_price || i.price) - i.price) * i.qty, 0))}</span>
                  </div>
                )}
                {cart.some(i => i.bonus_quantity > 0) && (
                  <div className="flex items-center justify-between mb-2 px-1 text-xs text-emerald-600">
                    <span>إجمالي وحدات البونص</span>
                    <span className="font-bold">+{cart.reduce((s, i) => s + (i.bonus_quantity || 0) * i.qty, 0)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between mb-4 p-3 md:p-4 bg-white rounded-2xl border border-gray-200 shadow-sm">
                  <span className="text-base md:text-lg font-bold text-gray-700 flex items-center gap-2">
                    <svg className="w-5 h-5 text-accent-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                    الإجمالي النهائي
                  </span>
                  <div className="text-left">
                    <span className="text-xl md:text-3xl font-black text-gray-900">{fmtIQD(cartTotal)}</span>
                  </div>
                </div>

                {selectedVendor && selectedVendor.min_order_amount > 0 && !checkMinOrderMet() && (
                  <div className="bg-gradient-to-r from-red-50 to-orange-50 border border-red-200 p-3 md:p-4 rounded-2xl mb-4 shadow-sm">
                    <p className="text-red-700 font-bold text-sm flex items-center gap-2">
                      <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      تحتاج لشراء <span className="text-red-600 text-base mx-1">{fmtIQD(selectedVendor.min_order_amount - cartTotal)}</span> إضافي للوصول للحد الأدنى
                    </p>
                  </div>
                )}

                <div className="flex gap-2.5 flex-col sm:flex-row">
                  <button onClick={placeOrder}
                    disabled={!checkMinOrderMet() || !customerPhone.trim() || !customerLocation.trim()}
                    className={`flex-1 py-3.5 rounded-xl font-black text-base hover:shadow-xl transition-all ${
                      checkMinOrderMet() && customerPhone.trim() && customerLocation.trim()
                        ? 'btn-success !py-3.5'
                        : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}>
                    إرسال الطلب
                  </button>
                  <button onClick={() => window.print()}
                    className="px-5 py-3.5 bg-white border border-gray-200 text-gray-700 rounded-xl font-bold hover:bg-gray-50 hover:shadow-md transition-all active:scale-[0.98]">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m0 0v-4a2 2 0 002-2h-4a2 2 0 00-2-2h-4a2 2 0 00-2 2v4h-4z" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Marketplace
