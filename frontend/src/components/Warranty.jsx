import { useState, useEffect, useRef } from 'react'
import axios from '../axios.js'
import { useBarcodeScanner } from '../hooks/useBarcodeScanner'

function Warranty() {
  const [warranties, setWarranties] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('all')
  const [showAddModal, setShowAddModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(null)
  const [formData, setFormData] = useState({
    product_id: '',
    duration_months: '',
    terms: '',
  })
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false)
  const [barcodeScanning, setBarcodeScanning] = useState(false)
  const [barcodeDetected, setBarcodeDetected] = useState('')
  const [manualBarcode, setManualBarcode] = useState('')
  const [scanMessage, setScanMessage] = useState('')
  const videoRef = useRef(null)
  const scannerStreamRef = useRef(null)
  const scanIntervalRef = useRef(null)
  const { manualScan } = useBarcodeScanner()

  const fetchWarranties = async () => {
    setLoading(true)
    try {
      const response = await axios.get('/warranties')
      setWarranties(response.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchProducts = async () => {
    try {
      const response = await axios.get('/products')
      setProducts(response.data)
    } catch (err) {
      console.error(err)
    }
  }

  useEffect(() => {
    fetchWarranties()
    fetchProducts()
    return () => {
      if (scannerStreamRef.current) {
        scannerStreamRef.current.getTracks().forEach(t => t.stop())
      }
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current)
      }
    }
  }, [])

  const startCameraScan = async () => {
    setShowBarcodeScanner(true)
    setBarcodeScanning(true)
    setBarcodeDetected('')
    setScanMessage('')
    setManualBarcode('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }
      })
      scannerStreamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.play()
      }
      if ('BarcodeDetector' in window) {
        const detector = new BarcodeDetector({ formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'] })
        scanIntervalRef.current = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return
          try {
            const barcodes = await detector.detect(videoRef.current)
            if (barcodes.length > 0) {
              const code = barcodes[0].rawValue
              setBarcodeDetected(code)
              stopCameraScan()
              handleBarcodeScanResult(code)
            }
          } catch (err) {
            console.error(err)
          }
        }, 500)
      } else {
        setBarcodeDetected('المتصفح لا يدعم المسح التلقائي. يرجى إدخال الباركود يدوياً.')
      }
    } catch (err) {
      console.error(err)
      setBarcodeDetected('تعذر الوصول إلى الكاميرا. يرجى إدخال الباركود يدوياً.')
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

  const closeScanner = () => {
    stopCameraScan()
    setShowBarcodeScanner(false)
    setBarcodeDetected('')
    setScanMessage('')
    setManualBarcode('')
  }

  const handleBarcodeScanResult = async (code) => {
    setScanMessage('جاري البحث عن المنتج...')
    try {
      const result = await manualScan(code)
      const item = result?.product || result
      if (item) {
        setFormData(prev => ({ ...prev, product_id: item.id }))
        setScanMessage(`تم العثور على المنتج: ${item.name}`)
        setTimeout(() => closeScanner(), 800)
      } else {
        setScanMessage('لم يتم العثور على منتج بهذا الباركود.')
      }
    } catch (err) {
      setScanMessage('حدث خطأ أثناء البحث عن المنتج.')
    }
  }

  const handleManualBarcodeSubmit = () => {
    if (!manualBarcode.trim()) return
    handleBarcodeScanResult(manualBarcode.trim())
  }

  const handleAddSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.post('/warranties', {
        ...formData,
        duration_months: parseInt(formData.duration_months),
      })
      setShowAddModal(false)
      setFormData({ product_id: '', duration_months: '', terms: '' })
      fetchWarranties()
    } catch (err) {
      console.error(err)
    }
  }

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.put(`/warranties/${showEditModal.id}`, {
        ...formData,
        duration_months: parseInt(formData.duration_months),
      })
      setShowEditModal(null)
      setFormData({ product_id: '', duration_months: '', terms: '' })
      fetchWarranties()
    } catch (err) {
      console.error(err)
    }
  }

  const handleDelete = async (id) => {
    if (confirm('هل أنت متأكد من حذف هذا الضمان؟')) {
      try {
        await axios.delete(`/warranties/${id}`)
        fetchWarranties()
      } catch (err) {
        console.error(err)
      }
    }
  }

  const getDates = (warranty) => {
    const start = new Date(warranty.created_at)
    const end = new Date(start)
    end.setMonth(end.getMonth() + parseInt(warranty.duration_months || 0))
    return { start, end }
  }

  const getStatus = (warranty) => {
    const { end } = getDates(warranty)
    const now = new Date()
    if (end <= now) return 'منتهي'
    const remainingMs = end - now
    const remainingDays = remainingMs / (1000 * 60 * 60 * 24)
    if (remainingDays <= 30) return 'قارب على الانتهاء'
    return 'نشط'
  }

  const statusMeta = {
    'نشط': { badge: 'badge-success', dot: 'bg-success-500' },
    'قارب على الانتهاء': { badge: 'badge-warning', dot: 'bg-amber-500' },
    'منتهي': { badge: 'badge-danger', dot: 'bg-red-500' },
  }

  const fmtDate = (d) => isNaN(d.getTime()) ? '—' : d.toLocaleDateString('ar-IQ')

  const filtered = filter === 'all'
    ? warranties
    : warranties.filter((w) => getStatus(w) === filter)

  const counts = {
    all: warranties.length,
    'نشط': warranties.filter((w) => getStatus(w) === 'نشط').length,
    'قارب على الانتهاء': warranties.filter((w) => getStatus(w) === 'قارب على الانتهاء').length,
    'منتهي': warranties.filter((w) => getStatus(w) === 'منتهي').length,
  }

  const needFollowUp = warranties.filter((w) => getStatus(w) !== 'منتهي')

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white mb-1">الضمان</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">متابعة الضمانات على المنتجات وتواريخ انتهائها</p>
        </div>
        <button onClick={() => setShowAddModal(true)} className="btn-primary btn-md w-fit">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
          إضافة ضمان
        </button>
      </div>

      {/* Need follow-up banner */}
      {needFollowUp.length > 0 && (
        <div className="card card-pad border-accent-200 dark:border-accent-800 bg-accent-50/60 dark:bg-accent-900/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 text-accent-700 dark:text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
            </div>
            <div>
              <p className="font-bold text-gray-900 dark:text-white text-sm">{needFollowUp.length} ضمان بحاجة إلى متابعة</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">راجع العناصر النشطة وقاربة الانتهاء أدناه</p>
            </div>
          </div>
        </div>
      )}

      {/* Status filter */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 overflow-x-auto">
        {[['all', 'الكل'], ['نشط', 'نشط'], ['قارب على الانتهاء', 'قارب على الانتهاء'], ['منتهي', 'منتهي']].map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)}
            className={`px-4 py-2.5 rounded-t-xl font-bold text-sm transition border-b-2 -mb-px whitespace-nowrap ${
              filter === id
                ? 'border-accent-500 text-accent-700 dark:text-accent-300 bg-accent-50 dark:bg-accent-900/20'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
            }`}>
            {label} ({counts[id]})
          </button>
        ))}
      </div>

      {loading && (
        <div className="text-center py-12">
          <div className="w-8 h-8 border-4 border-accent-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        </div>
      )}

      {!loading && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>المنتج</th>
                <th>الحالة</th>
                <th>تاريخ البداية</th>
                <th>تاريخ الانتهاء</th>
                <th>العميل / الطلب</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((warranty) => {
                const status = getStatus(warranty)
                const meta = statusMeta[status] || statusMeta['نشط']
                const { start, end } = getDates(warranty)
                return (
                  <tr key={warranty.id}>
                    <td>
                      <div className="font-bold text-gray-900 dark:text-white">{warranty.product?.name || 'غير معروف'}</div>
                      <div className="text-xs text-gray-400">{warranty.duration_months} شهر</div>
                    </td>
                    <td>
                      <span className={`badge ${meta.badge} gap-1.5 !py-1 !px-2.5`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                        {status}
                      </span>
                    </td>
                    <td className="text-gray-600 dark:text-gray-300 whitespace-nowrap">{fmtDate(start)}</td>
                    <td className={`whitespace-nowrap font-semibold ${status === 'منتهي' ? 'text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-300'}`}>{fmtDate(end)}</td>
                    <td className="text-gray-400">—</td>
                    <td>
                      <div className="flex gap-2">
                        <button onClick={() => {
                          setShowEditModal(warranty)
                          setFormData({
                            product_id: warranty.product_id,
                            duration_months: warranty.duration_months,
                            terms: warranty.terms
                          })
                        }} className="btn-outline btn-sm">تعديل</button>
                        <button onClick={() => handleDelete(warranty.id)} className="btn btn-sm bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 px-3">حذف</button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr><td colSpan="6" className="text-center py-14 text-gray-400 dark:text-gray-500 font-semibold">لا توجد ضمانات مطابقة</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowAddModal(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-black text-gray-900 dark:text-white">إضافة ضمان جديد</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">المنتج</label>
                <div className="flex gap-2">
                  <select
                    required
                    value={formData.product_id}
                    onChange={(e) => setFormData({ ...formData, product_id: e.target.value })}
                    className="select flex-1"
                  >
                    <option value="">اختر المنتج</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={startCameraScan}
                    className="btn-outline btn-md shrink-0"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    مسح باركود
                  </button>
                </div>
                {scanMessage && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{scanMessage}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">مدة الضمان (أشهر)</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={formData.duration_months}
                  onChange={(e) => setFormData({ ...formData, duration_months: e.target.value })}
                  className="input"
                  placeholder="12"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الشروط</label>
                <textarea
                  value={formData.terms}
                  onChange={(e) => setFormData({ ...formData, terms: e.target.value })}
                  className="input"
                  rows={3}
                  placeholder="شروط الضمان..."
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 btn-outline btn-lg">إلغاء</button>
                <button type="submit" className="flex-1 btn-success btn-lg">إضافة الضمان</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowEditModal(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-black text-gray-900 dark:text-white">تعديل الضمان</h3>
              <button onClick={() => setShowEditModal(null)} className="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">المنتج</label>
                <div className="flex gap-2">
                  <select
                    required
                    value={formData.product_id}
                    onChange={(e) => setFormData({ ...formData, product_id: e.target.value })}
                    className="select flex-1"
                  >
                    <option value="">اختر المنتج</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={startCameraScan}
                    className="btn-outline btn-md shrink-0"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    مسح باركود
                  </button>
                </div>
                {scanMessage && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{scanMessage}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">مدة الضمان (أشهر)</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={formData.duration_months}
                  onChange={(e) => setFormData({ ...formData, duration_months: e.target.value })}
                  className="input"
                  placeholder="12"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الشروط</label>
                <textarea
                  value={formData.terms}
                  onChange={(e) => setFormData({ ...formData, terms: e.target.value })}
                  className="input"
                  rows={3}
                  placeholder="شروط الضمان..."
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowEditModal(null)} className="flex-1 btn-outline btn-lg">إلغاء</button>
                <button type="submit" className="flex-1 btn-success btn-lg">حفظ التعديل</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBarcodeScanner && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={closeScanner}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">مسح الباركود</h3>
              <button onClick={closeScanner} className="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="relative bg-black rounded-xl overflow-hidden" style={{ minHeight: '280px' }}>
                <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
                {barcodeScanning && !barcodeDetected && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-16 h-16 border-4 border-accent-500 border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
                {!barcodeScanning && !barcodeDetected && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <p className="text-white text-sm font-semibold">اضغط "بدء المسح" لفتح الكاميرا</p>
                  </div>
                )}
              </div>
              {barcodeDetected && (
                <div className="bg-success-50 dark:bg-success-900/30 border border-success-200 dark:border-success-800 rounded-xl p-3">
                  <p className="text-success-700 dark:text-success-300 font-bold">{barcodeDetected.startsWith('المتصفح') || barcodeDetected.startsWith('تعذر') ? barcodeDetected : `تم التعرف على الباركود: ${barcodeDetected}`}</p>
                </div>
              )}
              {scanMessage && (
                <div className="bg-accent-50 dark:bg-accent-900/20 border border-accent-200 dark:border-accent-800 rounded-xl p-3">
                  <p className="text-accent-700 dark:text-accent-300 font-bold">{scanMessage}</p>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualBarcode}
                  onChange={(e) => setManualBarcode(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleManualBarcodeSubmit() }}
                  placeholder="أدخل الباركود يدوياً..."
                  className="input flex-1" dir="ltr"
                />
                <button type="button" onClick={handleManualBarcodeSubmit} className="btn-primary btn-md shrink-0">بحث</button>
              </div>
              <div className="flex gap-3">
                {!barcodeScanning ? (
                  <button onClick={startCameraScan} className="flex-1 btn-primary btn-lg">بدء المسح</button>
                ) : (
                  <button onClick={stopCameraScan} className="flex-1 btn-danger btn-lg">إيقاف المسح</button>
                )}
                <button onClick={closeScanner} className="flex-1 btn-outline btn-lg">إغلاق</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Warranty
