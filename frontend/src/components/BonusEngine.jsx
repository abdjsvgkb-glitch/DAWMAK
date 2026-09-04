import { useState, useEffect } from 'react'
import axios from '../axios.js'

function BonusEngine() {
  const [products, setProducts] = useState([])
  const [offers, setOffers] = useState([])
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState('offers')
  const [showCreate, setShowCreate] = useState(false)
  const [editOffer, setEditOffer] = useState(null)
  const [formData, setFormData] = useState({
    product_id: '',
    name: '',
    buy_quantity: '',
    get_quantity: '',
    is_active: true,
    starts_at: '',
    ends_at: '',
  })

  const fetchAll = async () => {
    setLoading(true)
    try {
      const [productsRes, offersRes, historyRes] = await Promise.all([
        axios.get('/bonus/products'),
        axios.get('/bonus/offers'),
        axios.get('/bonus/history'),
      ])
      setProducts(productsRes.data || [])
      setOffers(offersRes.data || [])
      setHistory(historyRes.data || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAll()
  }, [])

  const openCreate = () => {
    setEditOffer(null)
    setFormData({
      product_id: products[0]?.id || '',
      name: '',
      buy_quantity: '',
      get_quantity: '',
      is_active: true,
      starts_at: '',
      ends_at: '',
    })
    setShowCreate(true)
  }

  const openEdit = (offer) => {
    setShowCreate(false)
    setEditOffer(offer)
    setFormData({
      product_id: offer.product_id,
      name: offer.name || '',
      buy_quantity: offer.buy_quantity,
      get_quantity: offer.get_quantity,
      is_active: !!offer.is_active,
      starts_at: offer.starts_at || '',
      ends_at: offer.ends_at || '',
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      if (editOffer) {
        await axios.put(`/bonus/offers/${editOffer.id}`, {
          name: formData.name,
          buy_quantity: parseInt(formData.buy_quantity),
          get_quantity: parseInt(formData.get_quantity),
          is_active: formData.is_active,
          starts_at: formData.starts_at || null,
          ends_at: formData.ends_at || null,
        })
      } else {
        await axios.post('/bonus/offers', {
          product_id: formData.product_id,
          name: formData.name,
          buy_quantity: parseInt(formData.buy_quantity),
          get_quantity: parseInt(formData.get_quantity),
          is_active: formData.is_active,
          starts_at: formData.starts_at || null,
          ends_at: formData.ends_at || null,
        })
      }
      setShowCreate(false)
      setEditOffer(null)
      fetchAll()
    } catch (err) {
      console.error(err)
    }
  }

  const toggleOffer = async (offer) => {
    try {
      await axios.patch(`/bonus/offers/${offer.id}/toggle`)
      fetchAll()
    } catch (err) {
      console.error(err)
    }
  }

  const deleteOffer = async (offer) => {
    if (!confirm('هل تريد حذف عرض المكافأة هذا؟')) return
    try {
      await axios.delete(`/bonus/offers/${offer.id}`)
      fetchAll()
    } catch (err) {
      console.error(err)
    }
  }

  const productName = (id) => {
    const p = products.find((x) => x.id === id)
    return p ? p.name : `منتج #${id}`
  }

  const activeCount = offers.filter((o) => o.is_active).length

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white mb-1">عروض المكافآت</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">إنشاء وتعديل وتفعيل/إيقاف عروض «اشترِ X واحصل على Y»</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="badge badge-success w-fit">{activeCount} نشط</span>
          <button onClick={openCreate} className="btn-success btn-md">
            + عرض جديد
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-gray-200 dark:border-gray-700">
        {[
          ['offers', 'العروض'],
          ['history', 'السجل'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm font-bold border-b-2 transition-colors ${
              tab === key
                ? 'border-accent-600 text-accent-700 dark:text-white'
                : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="text-center py-12">
          <div className="w-8 h-8 border-4 border-accent-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        </div>
      )}

      {!loading && tab === 'offers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {offers.length === 0 && (
            <div className="col-span-full card card-pad text-center py-14 text-gray-500 dark:text-gray-400">
              <p className="font-semibold mb-1">لا توجد عروض مكافآت بعد</p>
              <p className="text-sm text-gray-400">أنشئ أول عرض «اشترِ X احصل على Y» الخاص بك.</p>
            </div>
          )}
          {offers.map((offer) => (
            <div key={offer.id} className="card card-pad hover:shadow-elevated transition-all">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white truncate">
                    {offer.name || productName(offer.product_id)}
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">المنتج: {productName(offer.product_id)}</p>
                  {offer.starts_at && (
                    <p className="text-xs text-gray-400 mt-0.5">
                      {offer.starts_at}{offer.ends_at ? ` إلى ${offer.ends_at}` : ''}
                    </p>
                  )}
                </div>
                <span className={`badge ${offer.is_active ? 'badge-success' : 'badge-neutral'}`}>
                  {offer.is_active ? 'نشط' : 'متوقف'}
                </span>
              </div>

              <div className="flex items-center gap-3 bg-success-50 dark:bg-success-900/20 border border-success-200 dark:border-success-800 p-3.5 rounded-xl mb-3">
                <svg className="w-8 h-8 text-success-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.7}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div className="text-sm font-bold text-success-800 dark:text-success-200 leading-snug">
                  <span className="text-success-950 dark:text-white">اشترِ {offer.buy_quantity}</span>
                  <span className="mx-1.5 text-success-500">+</span>
                  <span className="text-success-950 dark:text-white">احصل على {offer.get_quantity} مجانًا</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button onClick={() => openEdit(offer)} className="btn-outline btn-md flex-1">
                  تعديل
                </button>
                <button
                  onClick={() => toggleOffer(offer)}
                  className={`btn-md flex-1 ${offer.is_active ? 'btn-outline' : 'btn-success'}`}
                >
                  {offer.is_active ? 'إيقاف' : 'تفعيل'}
                </button>
                <button onClick={() => deleteOffer(offer)} className="btn-md btn-outline text-red-600">
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && tab === 'history' && (
        <div className="card card-pad overflow-hidden">
          {history.length === 0 ? (
            <div className="text-center py-12 text-gray-500 dark:text-gray-400 font-semibold">
              لا توجد مكافآت مسجّلة بعد
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-right text-gray-500 dark:text-gray-400">
                    <th className="py-2 pr-4 font-semibold">المنتج</th>
                    <th className="py-2 pr-4 font-semibold">المشترى</th>
                    <th className="py-2 pr-4 font-semibold">المكافأة</th>
                    <th className="py-2 pr-4 font-semibold">المصدر</th>
                    <th className="py-2 pr-4 font-semibold">الحالة</th>
                    <th className="py-2 font-semibold">التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="py-2 pr-4 font-semibold text-gray-800 dark:text-gray-200">{h.product?.name || `#${h.product_id}`}</td>
                      <td className="py-2 pr-4 text-gray-600 dark:text-gray-300">{h.purchased_quantity}</td>
                      <td className="py-2 pr-4 text-success-700 font-bold">+{h.bonus_quantity}</td>
                      <td className="py-2 pr-4 text-gray-600 dark:text-gray-300">
                        {{ order: 'طلب', pharmacy_pos: 'نقطة البيع', supplier: 'مورّد', return: 'مرتجع', reject: 'رفض' }[h.source] || h.source}
                      </td>
                      <td className="py-2 pr-4">
                        <span className={`badge ${h.status === 'reserved' ? 'badge-success' : 'badge-neutral'}`}>
                          {{ reserved: 'محجوز', released: 'مُحرَّر' }[h.status] || h.status}
                        </span>
                      </td>
                      <td className="py-2 text-gray-500">{new Date(h.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(showCreate || editOffer) && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => { setShowCreate(false); setEditOffer(null) }}
        >
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h3 className="text-xl font-black text-gray-900 dark:text-white">
                {editOffer ? 'تعديل عرض المكافأة' : 'عرض مكافأة جديد'}
              </h3>
              <button
                onClick={() => { setShowCreate(false); setEditOffer(null) }}
                className="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {!editOffer && (
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">المنتج</label>
                  <select
                    value={formData.product_id}
                    onChange={(e) => setFormData({ ...formData, product_id: e.target.value })}
                    className="input"
                    required
                  >
                    <option value="">اختر منتجًا</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} (المخزون: {p.quantity})</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">اسم العرض (اختياري)</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="input"
                  placeholder="مثال: عروض الصيف"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">كمية الشراء (X)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formData.buy_quantity}
                    onChange={(e) => setFormData({ ...formData, buy_quantity: e.target.value })}
                    className="input"
                    placeholder="10"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">كمية الهدية (Y)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formData.get_quantity}
                    onChange={(e) => setFormData({ ...formData, get_quantity: e.target.value })}
                    className="input"
                    placeholder="2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">البدء (اختياري)</label>
                  <input
                    type="date"
                    value={formData.starts_at}
                    onChange={(e) => setFormData({ ...formData, starts_at: e.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الانتهاء (اختياري)</label>
                  <input
                    type="date"
                    value={formData.ends_at}
                    onChange={(e) => setFormData({ ...formData, ends_at: e.target.value })}
                    className="input"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="w-4 h-4"
                />
                <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">تفعيل فورًا</label>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => { setShowCreate(false); setEditOffer(null) }}
                  className="flex-1 btn-outline btn-lg"
                >
                  إلغاء
                </button>
                <button type="submit" className="flex-1 btn-success btn-lg">
                  {editOffer ? 'حفظ التغييرات' : 'إنشاء العرض'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default BonusEngine
