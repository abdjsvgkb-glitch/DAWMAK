import { useState } from 'react'
import api from '../axios.js'

function ExcelImport() {
  const [file, setFile] = useState(null)
  const [headers, setHeaders] = useState([])
  const [mapping, setMapping] = useState({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const requiredFields = [
    { name: 'name', label: 'اسم المنتج', required: true },
    { name: 'price', label: 'السعر', required: true },
    { name: 'quantity', label: 'الكمية', required: true },
    { name: 'barcode', label: 'باركود', required: false },
    { name: 'expiry_date', label: 'تاريخ الانتهاء', required: false },
  ]

  const resetState = () => {
    setHeaders([])
    setMapping({})
    setError('')
    setResult(null)
  }

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0]
    if (selected) {
      setFile(selected)
      resetState()
    }
  }

  const handleUploadAndParse = async () => {
    if (!file) return

    const formData = new FormData()
    formData.append('file', file)
    setLoading(true)
    setError('')
    setResult(null)

    try {
      const response = await api.post('/import/parse', formData)
      const nextHeaders = response.data.headers || []
      const initialMapping = {}
      requiredFields.forEach((field) => {
        initialMapping[field.name] = guessHeader(field.name, nextHeaders)
      })

      setHeaders(nextHeaders)
      setMapping(initialMapping)
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ أثناء قراءة الملف.')
    } finally {
      setLoading(false)
    }
  }

  const handleConfirmMapping = async () => {
    const missing = requiredFields.filter((field) => field.required && !mapping[field.name])
    if (missing.length) {
      setError(`اربط الحقول المطلوبة أولاً: ${missing.map((field) => field.label).join('، ')}`)
      return
    }

    const formData = new FormData()
    formData.append('file', file)
    formData.append('mapping', JSON.stringify(mapping))
    setLoading(true)
    setError('')
    setResult(null)

    try {
      const response = await api.post('/import/execute', formData)
      setResult(response.data)
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ أثناء الاستيراد.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-3xl font-black text-gray-900 mb-2">استيراد البيانات</h1>
        <p className="text-gray-500">ارفع ملف CSV أو Excel واربط أعمدته بحقول المنتج.</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      {result && (
        <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-xl space-y-2">
          <p className="font-bold">تم الاستيراد: {result.success_count} نجاح، {result.failed_count} خطأ.</p>
          {result.errors?.length > 0 && (
            <div className="text-sm text-red-700 space-y-1">
              {result.errors.map((item, index) => <p key={index}>{item}</p>)}
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
        <h3 className="text-xl font-bold text-gray-900 mb-4">رفع الملف</h3>

        <label className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-gray-300 rounded-2xl cursor-pointer bg-gray-50 hover:bg-gray-100 transition-all">
          <div className="flex flex-col items-center justify-center pt-5 pb-6 text-center">
            <p className="mb-2 text-sm text-gray-500"><span className="font-semibold">اضغط لاختيار الملف</span> أو اسحبه هنا</p>
            <p className="text-xs text-gray-400">CSV, XLSX أو XLS حتى 10MB</p>
          </div>
          <input type="file" className="hidden" accept=".csv,.xlsx,.xls,.txt" onChange={handleFileChange} />
        </label>

        {file && (
          <div className="mt-4 flex items-center gap-4 p-4 bg-gray-50 rounded-xl">
            <div className="flex-1">
              <p className="font-semibold text-gray-900">{file.name}</p>
              <p className="text-sm text-gray-500">{(file.size / 1024).toFixed(2)} KB</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null)
                resetState()
              }}
              className="px-4 py-2 bg-red-100 text-red-700 rounded-lg font-semibold hover:bg-red-200"
            >
              إزالة
            </button>
          </div>
        )}

        {file && headers.length === 0 && (
          <button
            type="button"
            onClick={handleUploadAndParse}
            disabled={loading}
            className="mt-4 w-full px-6 py-3 bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 rounded-xl font-black hover:shadow-xl disabled:opacity-50"
          >
            {loading ? 'جاري قراءة الملف...' : 'قراءة الملف'}
          </button>
        )}
      </div>

      {headers.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
          <h3 className="text-xl font-bold text-gray-900 mb-4">تحديد الأعمدة</h3>
          <div className="space-y-4">
            {requiredFields.map((field) => (
              <div key={field.name} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <label className="block text-sm font-bold text-gray-700">
                  {field.label} {field.required && <span className="text-red-500">*</span>}
                </label>
                <select
                  value={mapping[field.name] || ''}
                  onChange={(e) => setMapping({ ...mapping, [field.name]: e.target.value })}
                  className="md:col-span-2 w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:border-yellow-500"
                >
                  <option value="">-- اختر العمود --</option>
                  {headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={header}>{header}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="mt-8 flex justify-end">
            <button
              type="button"
              onClick={handleConfirmMapping}
              disabled={loading}
              className="px-8 py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-black hover:shadow-xl disabled:opacity-50"
            >
              {loading ? 'جاري الاستيراد...' : 'تأكيد وتنفيذ الاستيراد'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function guessHeader(field, headers) {
  const aliases = {
    name: ['name', 'product', 'medicine', 'اسم', 'الاسم', 'منتج', 'دواء'],
    price: ['price', 'cost', 'سعر', 'السعر'],
    quantity: ['quantity', 'qty', 'stock', 'كمية', 'الكمية'],
    barcode: ['barcode', 'bar code', 'باركود'],
    expiry_date: ['expiry', 'expire', 'expiration', 'تاريخ', 'انتهاء', 'الصلاحية'],
  }

  const options = aliases[field] || []
  return headers.find((header) => options.some((alias) => header.toLowerCase().includes(alias.toLowerCase()))) || ''
}

export default ExcelImport
