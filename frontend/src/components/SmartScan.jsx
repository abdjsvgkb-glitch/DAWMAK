import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from '../axios.js'
import { useTheme } from '../ThemeContext.jsx'
import Quagga from '@ericblade/quagga2'
import { normalizeBarcode } from '../utils/barcode.js'

const DOC_TYPES = [
  {
    id: 'invoice',
    title: 'فاتورة شراء',
    desc: 'قراءة فاتورة المورد وتحويل بنودها إلى دفعات مخزون',
    icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  },
  {
    id: 'inventory',
    title: 'جرد مخزون',
    desc: 'قراءة كشف جرد وإضافته كدفعات مخزون',
    icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  },
  {
    id: 'receipt',
    title: 'إيصال بيع',
    desc: 'قراءة إيصال/مذكرة بيع واستخراج بنودها',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
  {
    id: 'prescription',
    title: 'وصفة طبية',
    desc: 'قراءة وصفة طبية — تحليل وعرض فقط دون إضافة مخزون',
    icon: 'M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z',
  },
]

const PROGRESS_STEPS = [
  'رفع الصورة والتحقق منها',
  'قراءة النص بالذكاء الاصطناعي',
  'استخراج بنود الأدوية وتطبيعها',
  'مطابقة المنتجات مع المخزون',
]

export default function SmartScan({ user }) {
  const navigate = useNavigate()
  const { darkMode, setDarkMode } = useTheme()
  const isPharmacy = user?.role === 'pharmacy'
  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const previewRef = useRef('')
  const barcodePhotoInputRef = useRef(null)
  const barcodePreviewRef = useRef('')

  const [viewMode, setViewMode] = useState('scan')
  const [scanType, setScanType] = useState('invoice')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [loading, setLoading] = useState(false)
  const [progressStep, setProgressStep] = useState(0)
  const [error, setError] = useState('')
  const [statusMsg, setStatusMsg] = useState('')

  const [scan, setScan] = useState(null)
  const [items, setItems] = useState([])
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [foreignCurrencyConfirmed, setForeignCurrencyConfirmed] = useState(false)
  const [barcodeValue, setBarcodeValue] = useState('')
  const [barcodeBusy, setBarcodeBusy] = useState(false)
  const [barcodeError, setBarcodeError] = useState('')
  const [barcodeResult, setBarcodeResult] = useState(null)
  const [barcodePhoto, setBarcodePhoto] = useState('')

  // Sell-plan modal state (for prescriptions)
  const [sellPlanOpen, setSellPlanOpen] = useState(false)
  const [sellPlanLoading, setSellPlanLoading] = useState(false)
  const [sellPlanItems, setSellPlanItems] = useState([])
  const [selectedAlts, setSelectedAlts] = useState({})

  useEffect(() => () => {
    if (previewRef.current.startsWith('blob:')) URL.revokeObjectURL(previewRef.current)
    if (barcodePreviewRef.current.startsWith('blob:')) URL.revokeObjectURL(barcodePreviewRef.current)
  }, [])

  const lookupBarcode = async (rawValue) => {
    const normalized = normalizeBarcode(rawValue)
    if (!normalized) {
      setBarcodeError('الباركود فارغ أو غير صالح.')
      return
    }
    setBarcodeBusy(true)
    setBarcodeError('')
    setBarcodeResult(null)
    try {
      const response = await axios.get(`/pharmacy/smart-scan/barcode/${encodeURIComponent(normalized)}`)
      setBarcodeValue(response.data?.barcode || normalized)
      setBarcodeResult(response.data)
      if (!response.data?.found) setBarcodeError('قرأنا رقم الباركود، لكن ما لقينا له اسماً بكتالوج حسابك أو قاعدة الأدوية.')
    } catch (err) {
      setBarcodeError(err.response?.data?.message || 'تعذر البحث عن هذا الباركود. حاول مرة ثانية.')
    } finally {
      setBarcodeBusy(false)
    }
  }

  const decodeBarcodeImage = async (photo) => {
    if (!photo) return
    if (barcodePreviewRef.current.startsWith('blob:')) URL.revokeObjectURL(barcodePreviewRef.current)
    const previewUrl = URL.createObjectURL(photo)
    barcodePreviewRef.current = previewUrl
    setBarcodePhoto(previewUrl)
    setBarcodeBusy(true)
    setBarcodeError('')
    setBarcodeResult(null)

    try {
      let decoded = ''
      if ('BarcodeDetector' in window && typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(photo)
          const supported = await window.BarcodeDetector.getSupportedFormats()
          const detector = new window.BarcodeDetector({ formats: supported })
          const detections = await detector.detect(bitmap)
          bitmap.close?.()
          decoded = detections?.[0]?.rawValue || ''
        } catch {
          // Keep the local 1D decoder as a compatibility fallback.
        }
      }

      if (!decoded) {
        const result = await new Promise((resolve) => {
          Quagga.decodeSingle({
            src: previewUrl,
            inputStream: { size: 1600 },
            locator: { patchSize: 'medium', halfSample: false },
            locate: true,
            decoder: { readers: ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader', 'code_128_reader', 'code_39_reader', 'i2of5_reader'] },
          }, resolve)
        })
        decoded = result?.codeResult?.code || ''
      }

      if (!decoded) {
        setBarcodeError('ما قدرنا نقرأه. صوّر الباركود وحده، قريب ومستقيم، وبإضاءة بدون انعكاس.')
        return
      }
      setBarcodeValue(normalizeBarcode(decoded))
      await lookupBarcode(decoded)
    } catch {
      setBarcodeError('تعذر قراءة الصورة. جرّب صورة أوضح أو أدخل رقم الباركود يدوياً.')
    } finally {
      setBarcodeBusy(false)
    }
  }

  const setPreviewUrl = (url) => {
    if (previewRef.current.startsWith('blob:')) URL.revokeObjectURL(previewRef.current)
    previewRef.current = url || ''
    setPreview(url || '')
  }

  const optimizeImage = async (source) => {
    if (!source?.type?.startsWith('image/') || typeof createImageBitmap !== 'function') return source
    try {
      const bitmap = await createImageBitmap(source)
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      canvas.getContext('2d', { alpha: false }).drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close?.()
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
      if (!blob || blob.size >= source.size) return source
      return new File([blob], `${source.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg', lastModified: source.lastModified })
    } catch {
      return source
    }
  }

  useEffect(() => {
    if (!loading) {
      setProgressStep(0)
      return
    }
    setProgressStep(1)
    const t1 = setTimeout(() => setProgressStep(2), 1800)
    const t2 = setTimeout(() => setProgressStep(3), 5000)
    const t3 = setTimeout(() => setProgressStep(4), 9500)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(t3)
    }
  }, [loading])

  const loadHistory = async () => {
    setHistoryLoading(true)
    try {
      const res = await axios.get('/pharmacy/smart-scan/history')
      setHistory(res.data?.data || [])
    } catch {
      setHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }

  const analyzeImage = async (targetFile, typeOverride = scanType) => {
    if (!targetFile) return
    setFile(targetFile)
    setPreviewUrl(URL.createObjectURL(targetFile))
    setScan(null)
    setItems([])
    setForeignCurrencyConfirmed(false)
    setError('')
    setStatusMsg('')
    setLoading(true)

    try {
      const form = new FormData()
      const optimized = await optimizeImage(targetFile)
      form.append('image', optimized)
      form.append('scan_type', typeOverride)
      const res = await axios.post('/pharmacy/smart-scan/analyze', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setScan(res.data.scan)
      setItems(Array.isArray(res.data.items) ? res.data.items : [])
      if (res.data.message) setStatusMsg(res.data.message)
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر قراءة الصورة، تأكد من وضوحها وحاول مجدداً.')
    } finally {
      setLoading(false)
    }
  }

  const updateItemField = (idx, field, value) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)))
  }

  const handleConfirmInventory = async () => {
    if (!scan?.id) return
    if (foreignCurrency && !foreignCurrencyConfirmed) {
      setError('عملة الفاتورة ليست الدينار. حوّل كلفة الشراء لكل صنف إلى د.ع وفعّل التأكيد قبل الإضافة.')
      return
    }
    const missing = items.find((it) => !Number.isInteger(Number(it.quantity)) || Number(it.quantity) < 1 || (!isPharmacy && (!it.expiry_date || new Date(`${String(it.expiry_date).slice(0, 10)}T00:00:00`) < new Date(new Date().toDateString()))) || (!isPharmacy && !it.matched_product_id && Number(it.retail_price) <= 0))
    if (missing) {
      setError('راجع الكمية وتاريخ الصلاحية وسعر البيع لكل صنف جديد قبل الإضافة.')
      return
    }
    setConfirming(true)
    setError('')
    try {
      const payload = {
        items: items.map((it) => ({
          id: it.id,
          name: it.name || it.normalized_name || it.raw_name,
          barcode: it.barcode || null,
          quantity: Number(it.quantity),
          price: Number(it.price || 0),
          retail_price: it.retail_price === '' ? null : Number(it.retail_price || 0),
          batch_number: it.batch_number || null,
          expiry_date: it.expiry_date ? String(it.expiry_date).slice(0, 10) : null,
        })),
      }
      const res = await axios.post(`/pharmacy/smart-scan/${scan.id}/confirm`, payload)
      setStatusMsg(res.data?.message || 'تمت إضافة الأصناف للمخزون بنجاح.')
      setScan((prev) => (prev ? { ...prev, status: 'confirmed' } : prev))
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تأكيد الإضافة للمخزون.')
    } finally {
      setConfirming(false)
    }
  }

  const handleCancelScan = async () => {
    if (scan?.id) {
      try { await axios.post(`/pharmacy/smart-scan/${scan.id}/cancel`) } catch {}
    }
    setScan(null)
    setItems([])
    setForeignCurrencyConfirmed(false)
    setFile(null)
    setPreviewUrl('')
    setError('')
    setStatusMsg('')
  }

  const handleOpenSellPlan = async () => {
    if (!scan?.id) return
    setSellPlanOpen(true)
    setSellPlanLoading(true)
    setSelectedAlts({})
    try {
      const res = await axios.get(`/pharmacy/smart-scan/${scan.id}/sell-plan`)
      setSellPlanItems(Array.isArray(res.data?.items) ? res.data.items : [])
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تجهيز خطة البيع والبدائل.')
      setSellPlanOpen(false)
    } finally {
      setSellPlanLoading(false)
    }
  }

  const handleSendSellPlanToPos = () => {
    const posItems = []
    sellPlanItems.forEach((entry, idx) => {
      const match = entry.match || entry.inventory_item || (entry.status === 'available' ? entry : null)
      const chosenAlt = selectedAlts[idx] || (Array.isArray(entry.alternatives) && entry.alternatives.length === 1 && entry.status !== 'available' ? entry.alternatives[0] : null)

      if (entry.status === 'available' && (entry.inventory_id || match?.id)) {
        posItems.push({
          id: entry.inventory_id || match.id,
          name: entry.matched_name || match?.name || entry.name || entry.raw_name,
          selling_price: Number(entry.price ?? match?.selling_price ?? 0),
          price: Number(entry.price ?? match?.selling_price ?? 0),
          quantity: Number(entry.available_qty ?? match?.quantity ?? 10),
          requested_qty: Number(entry.requested_qty ?? entry.quantity ?? 1),
        })
      } else if (chosenAlt && chosenAlt.id) {
        posItems.push({
          id: chosenAlt.id,
          name: chosenAlt.name,
          selling_price: Number(chosenAlt.selling_price ?? chosenAlt.price ?? 0),
          price: Number(chosenAlt.selling_price ?? chosenAlt.price ?? 0),
          quantity: Number(chosenAlt.quantity ?? chosenAlt.available_qty ?? 10),
          requested_qty: Number(entry.requested_qty ?? entry.quantity ?? 1),
        })
      }
    })

    if (posItems.length === 0) {
      setError('لا توجد أصناف متوفرة أو بدائل مختارة لإضافتها للفاتورة.')
      return
    }

    sessionStorage.setItem('smart_scan_pos_cart', JSON.stringify(posItems))
    setSellPlanOpen(false)
    navigate(isPharmacy ? '/pharmacy/pos' : '/pos')
  }

  const rawText = scan?.extracted_data?.raw_text || ''
  const extractedCurrency = scan?.extracted_data?.fields?.currency
  const currencyLabel = typeof extractedCurrency === 'object' ? extractedCurrency?.value : extractedCurrency
  const foreignCurrency = Boolean(currencyLabel && !/iqd|دينار|د\.ع|عراقي/i.test(String(currencyLabel)))

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header + Top Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-800 text-white flex items-center justify-center shadow-lg">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7V5a2 2 0 012-2h2m10 0h2a2 2 0 012 2v2m0 10v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M9 12h6m-3-3v6" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-900 dark:text-white">المسح الذكي</h1>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
              اقرأ المستندات بالذكاء الاصطناعي وأضفها للمخزون أو الفاتورة بنقرة واحدة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setDarkMode(!darkMode)} aria-label={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'} aria-pressed={darkMode} className="h-10 w-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 flex items-center justify-center" title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}>
            {darkMode ? '☀' : '☾'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('scan')}
            className={`px-4 py-2 rounded-xl text-sm font-bold border transition ${
              viewMode === 'scan'
                ? 'bg-accent-600 text-white border-accent-600 shadow'
                : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
            }`}
          >
            مسح جديد
          </button>
          <button
            type="button"
            onClick={() => { setViewMode('history'); loadHistory() }}
            className={`px-4 py-2 rounded-xl text-sm font-bold border transition ${
              viewMode === 'history'
                ? 'bg-accent-600 text-white border-accent-600 shadow'
                : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
            }`}
          >
            السجل
          </button>
        </div>
      </div>

      {viewMode === 'scan' && (
        <section className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-black text-gray-900 dark:text-white">تعرف على الدواء من الباركود</h2>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">صوّر الباركود أو أدخل رقمه. نبحث أولاً بكتالوج حسابك ثم بقاعدة الأدوية؛ البحث ما يضيف مخزون.</p>
            </div>
            <input ref={barcodePhotoInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { const photo = event.target.files?.[0]; event.target.value = ''; decodeBarcodeImage(photo) }} />
            <button type="button" onClick={() => barcodePhotoInputRef.current?.click()} disabled={barcodeBusy} className="px-4 py-2.5 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-sm font-bold disabled:opacity-50">
              {barcodeBusy ? 'جارِ قراءة الباركود…' : 'التقاط صورة الباركود'}
            </button>
          </div>
          <form className="flex flex-col sm:flex-row gap-2" onSubmit={(event) => { event.preventDefault(); lookupBarcode(barcodeValue) }}>
            <input value={barcodeValue} onChange={(event) => setBarcodeValue(event.target.value)} inputMode="numeric" autoComplete="off" dir="ltr" placeholder="أو اكتب رقم الباركود" className="input flex-1" />
            <button type="submit" disabled={barcodeBusy || !barcodeValue.trim()} className="px-4 py-2 rounded-xl border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-100 font-bold text-sm disabled:opacity-50">بحث</button>
          </form>
          {barcodePhoto && <img src={barcodePhoto} alt="صورة الباركود" className="max-h-40 max-w-full object-contain rounded-lg border border-gray-200 dark:border-gray-700" />}
          {barcodeError && <div role="status" className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs">{barcodeError}</div>}
          {barcodeResult?.found && (
            <div className="rounded-xl border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-green-800 dark:text-green-300 font-bold">{barcodeResult.product ? 'موجود بكتالوج حسابك' : 'تعرّفنا عليه بقاعدة الأدوية'}</p>
                  <h3 className="text-lg font-black text-gray-900 dark:text-white">{barcodeResult.product?.name || barcodeResult.reference?.name}</h3>
                  {(barcodeResult.product?.scientific_name || barcodeResult.reference?.scientific_name) && <p className="text-sm text-gray-600 dark:text-gray-300">{barcodeResult.product?.scientific_name || barcodeResult.reference?.scientific_name}</p>}
                  {barcodeResult.reference?.strength && <p className="text-xs text-gray-600 dark:text-gray-300">{barcodeResult.reference.strength}{barcodeResult.reference.dosage_form ? ` · ${barcodeResult.reference.dosage_form}` : ''}{barcodeResult.reference.manufacturer ? ` · ${barcodeResult.reference.manufacturer}` : ''}</p>}
                </div>
                <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(barcodeResult.product?.name || barcodeResult.reference?.name || '') } catch {} }} className="px-3 py-2 rounded-lg border border-green-300 dark:border-green-700 text-green-900 dark:text-green-200 text-xs font-bold">نسخ الاسم</button>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400" dir="ltr">{barcodeResult.barcode}</p>
              {barcodeResult.product && barcodeResult.reference && barcodeResult.product.name !== barcodeResult.reference.name && (
                <p className="text-xs text-amber-800 dark:text-amber-200">اسم كتالوجك يختلف عن الاسم المرجعي؛ راجع العبوة قبل ربطه بفاتورة.</p>
              )}
            </div>
          )}
        </section>
      )}

      {viewMode === 'history' ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-gray-900 dark:text-white">سجل عمليات المسح</h2>
          {historyLoading ? (
            <p className="text-sm text-gray-500 py-8 text-center">جارٍ التحميل...</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-gray-500 py-8 text-center">لا توجد عمليات مسح سابقة.</p>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {history.map((h) => (
                <div key={h.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-gray-900 dark:text-white">
                      {DOC_TYPES.find((d) => d.id === h.scan_type)?.title || h.scan_type} · #{h.id}
                    </div>
                    <div className="text-xs text-gray-500">
                      {h.items_count} صنف · الحالة: {h.status} · ثقة {Math.round(Number(h.confidence || 0) * 100)}%
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await axios.get(`/pharmacy/smart-scan/${h.id}`)
                      setForeignCurrencyConfirmed(false)
                      setScanType(res.data.scan.scan_type)
                      setScan(res.data.scan)
                      setItems(res.data.items || [])
                      setPreviewUrl(res.data.preview_url || '')
                      setViewMode('scan')
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-brand-800 text-white text-xs font-bold"
                  >
                    فتح المراجعة
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 shadow-sm space-y-6">
          {/* 4 Document Type Cards */}
          <div>
            <h2 className="text-base font-black text-gray-900 dark:text-white">اختر نوع المستند</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 mb-4">
              سيستخدم الذكاء الاصطناعي نوع المستند لقراءته بدقة أكبر.
            </p>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {DOC_TYPES.map((doc) => {
                const active = scanType === doc.id
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setScanType(doc.id)
                      setScan(null)
                      setItems([])
                      setError('')
                      setStatusMsg('')
                    }}
                    className={`text-right p-4 rounded-2xl border-2 transition-all flex flex-col items-end justify-between min-h-[120px] ${
                      active
                        ? 'border-accent-600 bg-accent-50/40 dark:bg-accent-900/20 shadow-sm'
                        : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${
                        active ? 'bg-accent-600 text-white' : 'bg-brand-900 text-white'
                      }`}
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d={doc.icon} />
                      </svg>
                    </div>
                    <div className="w-full text-right">
                      <div className="font-bold text-sm text-gray-900 dark:text-white">{doc.title}</div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                        {doc.desc}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Loading Progress Steps */}
          {loading ? (
            <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-8 text-center space-y-5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-900 flex items-center justify-center">
                <svg className="w-6 h-6 text-white animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              </div>
              <h3 className="text-base font-black text-gray-900 dark:text-white">الذكاء الاصطناعي يعالج المستند...</h3>
              <div className="max-w-md mx-auto space-y-2.5 text-right">
                {PROGRESS_STEPS.map((label, i) => {
                  const stepNum = i + 1
                  const done = progressStep > stepNum
                  const active = progressStep === stepNum
                  return (
                    <div
                      key={label}
                      className={`px-4 py-2.5 rounded-xl border flex items-center justify-between text-xs font-bold transition ${
                        done
                          ? 'bg-green-50 border-green-200 text-green-800'
                          : active
                            ? 'bg-blue-50 border-blue-200 text-blue-800'
                            : 'bg-gray-50 border-gray-200 text-gray-400'
                      }`}
                    >
                      <span>{label}</span>
                      <span>{done ? '✓' : active ? '⏳' : '•'}</span>
                    </div>
                  )
                })}
              </div>
              <p className="text-xs text-gray-400">قد يستغرق الأمر 15–20 ثانية حسب وضوح الصورة.</p>
            </div>
          ) : !scan ? (
            /* Upload Zone */
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragActive(false)
                analyzeImage(e.dataTransfer.files?.[0])
              }}
              className={`border-2 border-dashed rounded-2xl p-8 text-center transition ${
                dragActive
                  ? 'border-accent-600 bg-accent-50/40'
                  : 'border-gray-300 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/30'
              }`}
            >
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/jpg" onChange={(e) => analyzeImage(e.target.files?.[0])} className="hidden" />
              <input ref={cameraInputRef} type="file" accept="image/jpeg,image/png,image/jpg" capture="environment" onChange={(e) => analyzeImage(e.target.files?.[0])} className="hidden" />

              <div className="space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-brand-900 text-white flex items-center justify-center shadow">
                  <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <div className="font-bold text-sm text-gray-800 dark:text-gray-200">اسحب الصورة هنا أو اضغط للاختيار</div>
                <div className="text-xs text-gray-500">JPG أو PNG — بحد أقصى 10 ميجابايت</div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button type="button" onClick={() => cameraInputRef.current?.click()} className="px-5 py-2.5 rounded-xl bg-accent-600 hover:bg-accent-700 text-white font-bold text-xs shadow">
                    التصوير الآن
                  </button>
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="px-5 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 font-bold text-xs">
                    اختيار من الجهاز
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs font-semibold">
              {statusMsg}
            </div>
          )}
          {scan && foreignCurrency && scan.status !== 'confirmed' && (
            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold">
              <input type="checkbox" checked={foreignCurrencyConfirmed} onChange={(e) => setForeignCurrencyConfirmed(e.target.checked)} className="mt-0.5 accent-amber-600" />
              <span>الفاتورة بعملة {String(currencyLabel)}. عدّلت كلفة الشراء في كل صنف إلى الدينار العراقي (د.ع)؛ الأسعار في النظام تُحفظ بالدينار.</span>
            </label>
          )}

          {/* Side-by-Side Results (Matches Reference Screenshots) */}
          {scan && !loading && (
            <div className="space-y-4">
              <div className="grid lg:grid-cols-12 gap-5 items-start">
                {/* Item Cards */}
                <div className="lg:col-span-7 space-y-3">
                  {items.map((item, idx) => {
                    const rawConf = Number(item.confidence || 0)
                    const confPct = rawConf > 0 && rawConf <= 1 ? Math.round(rawConf * 100) : Math.round(rawConf)
                      const uncertain = Boolean(item.is_uncertain || confPct < 90 || item.source === 'handwritten')
                    return (
                      <div key={item.id || idx} className="rounded-2xl border-2 border-amber-300/70 dark:border-amber-700/50 bg-white dark:bg-gray-900 p-4 space-y-3 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-7 h-7 rounded-full bg-brand-900 text-white text-xs font-black flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <div>
                              <div className="font-black text-base text-gray-900 dark:text-white">
                                {item.name || item.normalized_name || item.raw_name}
                              </div>
                              <div className="text-[11px] font-bold text-amber-600">
                                ثقة: {confPct}% {item.note ? `· ${item.note}` : '— نص يدوي'}
                                {item.scientific_name ? ` · ${item.scientific_name}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {uncertain && (
                              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                                ⚠ غير مؤكد — راجعه
                              </span>
                            )}
                            <div className="text-left">
                              <div className="text-[10px] text-gray-400">{isPharmacy ? 'سعر الوحدة المستخرج' : 'كلفة الشراء المستخرجة'}</div>
                              <div className="font-black text-sm text-gray-900 dark:text-white" dir="ltr">
                                {Number(item.price || 0).toFixed(2)} {currencyLabel || 'حسب الفاتورة'}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                          <div className="col-span-2">
                            <label className="block text-[11px] text-gray-500 mb-1">اسم الدواء — راجعه مقابل الفاتورة</label>
                            <input type="text" value={item.name || ''} onChange={(e) => updateItemField(idx, 'name', e.target.value)} className="input py-1.5" />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[11px] text-gray-500 mb-1">الباركود (اختياري)</label>
                            <input type="text" inputMode="numeric" value={item.barcode || ''} onChange={(e) => updateItemField(idx, 'barcode', e.target.value)} className="input py-1.5" dir="ltr" />
                          </div>
                          <div>
                            <label className="block text-[11px] text-gray-500 mb-1">الكمية</label>
                            <input
                              type="number"
                              min="1"
                              value={item.quantity ?? ''}
                              onChange={(e) => updateItemField(idx, 'quantity', e.target.value)}
                              className="input py-1.5 text-center"
                              dir="ltr"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-gray-500 mb-1">{foreignCurrency ? 'كلفة الشراء بعد التحويل إلى د.ع' : isPharmacy ? 'كلفة الوحدة حسب المستند' : 'كلفة الشراء للوحدة (د.ع)'}</label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.price || 0}
                              onChange={(e) => updateItemField(idx, 'price', e.target.value)}
                              className="input py-1.5 text-center"
                              dir="ltr"
                            />
                          </div>
                          {!isPharmacy && <div>
                            <label className="block text-[11px] text-gray-500 mb-1">{item.matched_product_id ? 'سعر البيع الحالي' : 'سعر البيع للصنف الجديد'}</label>
                            <input type="number" min="0" step="0.01" value={item.retail_price ?? ''} readOnly={Boolean(item.matched_product_id)} onChange={(e) => updateItemField(idx, 'retail_price', e.target.value)} className="input py-1.5 text-center read-only:bg-gray-100 dark:read-only:bg-gray-800" dir="ltr" />
                          </div>}
                          <div>
                            <label className="block text-[11px] text-gray-500 mb-1">رقم التشغيلة</label>
                            <input
                              type="text"
                              value={item.batch_number || ''}
                              onChange={(e) => updateItemField(idx, 'batch_number', e.target.value)}
                              placeholder="اختياري"
                              className="input py-1.5 text-center"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-gray-500 mb-1">تاريخ الصلاحية</label>
                            <input
                              type="date"
                              value={item.expiry_date ? String(item.expiry_date).slice(0, 10) : ''}
                              onChange={(e) => updateItemField(idx, 'expiry_date', e.target.value)}
                              className="input py-1.5 text-center"
                              dir="ltr"
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Image Preview + Raw Extracted Text */}
                <div className="lg:col-span-5 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 bg-gray-50/50 dark:bg-gray-800/30 space-y-3">
                  {preview && (
                    <img src={preview} alt="صورة المستند" className="w-full max-h-[420px] object-contain rounded-xl shadow" />
                  )}
                  {rawText && (
                    <details>
                      <summary className="cursor-pointer text-xs font-bold text-gray-600 dark:text-gray-300">
                        عرض النص المستخرج
                      </summary>
                      <pre className="mt-2 p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs whitespace-pre-wrap">
                        {rawText}
                      </pre>
                    </details>
                  )}
                </div>
              </div>

              {/* Sticky Bottom Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-200 dark:border-gray-800">
                <div className="flex flex-wrap gap-2">
                  {scan.scan_type === 'prescription' ? (
                    <button
                      type="button"
                      onClick={handleOpenSellPlan}
                      className="px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-xs shadow"
                    >
                      + بيع هذه الأدوية
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={confirming || scan.status === 'confirmed'}
                      onClick={handleConfirmInventory}
                      className="px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-xs shadow disabled:opacity-50"
                    >
                      {confirming ? 'جارٍ التأكيد...' : scan.status === 'confirmed' ? '✓ تمت الإضافة للمخزون' : '+ تأكيد وإضافة للمخزون'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCancelScan}
                    className="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs border border-red-200"
                  >
                    إلغاء المسح
                  </button>
                  <button
                    type="button"
                    onClick={() => { setScan(null); setItems([]); setPreviewUrl(''); setStatusMsg('') }}
                    className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs"
                  >
                    مسح جديد
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sell Plan Modal (Available + Alternatives -> Send to POS) */}
      {sellPlanOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setSellPlanOpen(false)}>
          <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 max-w-2xl w-full max-h-[85vh] overflow-y-auto shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">خطة بيع الوصفة والبدائل</h3>
              <button type="button" onClick={() => setSellPlanOpen(false)} className="text-gray-400 hover:text-gray-700 font-bold">✕</button>
            </div>

            {sellPlanLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">جارٍ مطابقة الأدوية والبحث عن بدائل في مخزونك...</p>
            ) : (
              <div className="space-y-3">
                {sellPlanItems.map((entry, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-gray-900 dark:text-white">
                        {entry.name || entry.raw_name || entry.normalized_name}
                      </span>
                      {entry.status === 'available' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-bold">
                          متوفر ({entry.available_qty ?? '✓'})
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 text-xs font-bold">
                          غير متوفر
                        </span>
                      )}
                    </div>

                    {entry.status !== 'available' && Array.isArray(entry.alternatives) && entry.alternatives.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {entry.alternatives.map((alt) => {
                          const picked = selectedAlts[idx]?.id === alt.id
                          return (
                            <button
                              key={alt.id}
                              type="button"
                              onClick={() => setSelectedAlts((p) => ({ ...p, [idx]: picked ? null : alt }))}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                picked ? 'bg-accent-600 text-white border-accent-600' : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}
                            >
                              بديل: {alt.name}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleSendSellPlanToPos}
                  className="w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm"
                >
                  إرسال الأدوية المتوفرة والبدائل إلى نقطة البيع
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
