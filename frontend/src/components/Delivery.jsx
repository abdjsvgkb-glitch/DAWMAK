import { useState, useEffect } from 'react'
import axios from '../axios'

const Delivery = ({ user }) => {
  const [deliveries, setDeliveries] = useState([])
  const [captains, setCaptains] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedDelivery, setSelectedDelivery] = useState(null)
  const [selectedCaptain, setSelectedCaptain] = useState('')
  const [orderSearch, setOrderSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchingOrder, setSearchingOrder] = useState(false)
  const [newDelivery, setNewDelivery] = useState({
    order_id: '',
    driver_id: '',
    driver_name: '',
    driver_phone: '',
    pharmacy_name: '',
    pharmacy_address: '',
    delivery_notes: '',
  })
  const [showAddModal, setShowAddModal] = useState(false)

  const loadDeliveries = async () => {
    setLoading(true)
    try {
      let url = '/deliveries'
      if (user?.role === 'captain') {
        url = '/deliveries/my-deliveries'
      }
      const res = await axios.get(url)
      setDeliveries(res.data)
    } catch (err) {
      console.error('Failed to load deliveries:', err)
      alert('فشل تحميل التوصيلات')
    } finally {
      setLoading(false)
    }
  }

  const [supplierLocations, setSupplierLocations] = useState([])

  const loadSupplierLocations = async () => {
    try {
      const res = await axios.get('/suppliers/locations')
      setSupplierLocations(res.data)
    } catch (err) {
      console.error('Failed to load supplier locations:', err)
    }
  }

  useEffect(() => {
    if (user?.role !== 'captain') {
      loadSupplierLocations()
      const interval = setInterval(loadSupplierLocations, 30000)
      return () => clearInterval(interval)
    }
  }, [user])

  const loadCaptains = async () => {
    try {
      if (user?.role !== 'captain') {
        const res = await axios.get('/deliveries/captains')
        setCaptains(res.data)
      }
    } catch (err) {
      console.error('Failed to load captains:', err)
    }
  }

  useEffect(() => {
    loadDeliveries()
    loadCaptains()
  }, [user])

  const handleMarkDelivered = async (deliveryId) => {
    try {
      await axios.post(`/deliveries/${deliveryId}/mark-delivered`)
      alert('تم تسجيل التوصيل بنجاح')
      loadDeliveries()
    } catch (err) {
      console.error('Failed to mark as delivered:', err)
      alert('فشل تسجيل التوصيل')
    }
  }

  const handleAssignCaptain = async (deliveryId) => {
    if (!selectedCaptain) {
      alert('يرجى اختيار المندوب')
      return
    }
    try {
      await axios.post(`/deliveries/${deliveryId}/assign-driver`, {
        driver_id: selectedCaptain,
        driver_phone: selectedDelivery.driver_phone || '',
        pharmacy_name: selectedDelivery.pharmacy_name || '',
        pharmacy_address: selectedDelivery.pharmacy_address || '',
      })
      alert('تم تعيين المندوب بنجاح')
      setSelectedDelivery(null)
      setSelectedCaptain('')
      loadDeliveries()
    } catch (err) {
      console.error('Failed to assign driver:', err)
      alert('فشل تعيين المندوب')
    }
  }

  const handleUpdateLocation = async (deliveryId) => {
    try {
      if (!navigator.geolocation) {
        alert('المتصفح لا يدعم تحديد الموقع')
        return
      }
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            await axios.post(`/deliveries/${deliveryId}/update-location`, {
              lat: position.coords.latitude,
              lng: position.coords.longitude,
            })
            alert('تم تحديث الموقع بنجاح')
            loadDeliveries()
          } catch (err) {
            console.error('Failed to update location:', err)
            alert('فشل تحديث الموقع')
          }
        },
        (error) => {
          console.error('Geolocation error:', error)
          alert('فشل الحصول على الموقع')
        }
      )
    } catch (err) {
      console.error('Failed to update location:', err)
      alert('فشل تحديث الموقع')
    }
  }

  const searchOrders = async () => {
    if (!orderSearch.trim()) return
    setSearchingOrder(true)
    try {
      const res = await axios.get(`/orders?search=${orderSearch}`)
      setSearchResults(res.data)
    } catch (err) {
      console.error('Failed to search orders:', err)
    } finally {
      setSearchingOrder(false)
    }
  }

  const selectOrder = (order) => {
    setNewDelivery({
      order_id: order.id,
      driver_id: '',
      driver_name: order.customer_name || order.client?.name || '',
      driver_phone: order.customer_phone || '',
      pharmacy_name: order.pharmacy?.store_name || order.pharmacy?.name || order.customer_name || '',
      pharmacy_address: order.customer_location || '',
      delivery_notes: '',
    })
    setOrderSearch('')
    setSearchResults([])
  }

  const handleAddDelivery = async (e) => {
    e.preventDefault()
    try {
      await axios.post('/deliveries', newDelivery)
      alert('تم إضافة التوصيل بنجاح')
      setShowAddModal(false)
      setNewDelivery({
        order_id: '',
        driver_id: '',
        driver_name: '',
        driver_phone: '',
        pharmacy_name: '',
        pharmacy_address: '',
        delivery_notes: '',
      })
      loadDeliveries()
    } catch (err) {
      console.error('Failed to add delivery:', err)
      alert('فشل إضافة التوصيل')
    }
  }

  const formatStatus = (status) => {
    const map = {
      pending: { label: 'قيد الانتظار', color: 'bg-yellow-100 text-yellow-800' },
      assigned: { label: 'بانتظار موافقة المندوب', color: 'bg-blue-100 text-blue-800' },
      accepted: { label: 'قبل المندوب', color: 'bg-indigo-100 text-indigo-800' },
      received: { label: 'قيد التوصيل', color: 'bg-orange-100 text-orange-800' },
      declined: { label: 'رفض المندوب', color: 'bg-red-100 text-red-800' },
      delivered: { label: 'تم التوصيل', color: 'bg-green-100 text-green-800' },
    }
    return map[status?.toLowerCase()] || { label: status || 'غير محدد', color: 'bg-gray-100 text-gray-800' }
  }

  const formatTime = (value) => value ? new Date(value).toLocaleString('ar-IQ', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : null

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-xl">جاري التحميل...</div>
      </div>
    )
  }

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      <div className="mb-6 flex justify-between items-center flex-wrap gap-2">
        <h1 className="text-3xl font-bold text-gray-800">إدارة التوصيلات</h1>
        <div className="flex gap-2">
          {user?.role !== 'captain' && (
            <>
              <button
                onClick={() => {
                  const section = document.getElementById('supplier-locations')
                  if (section) section.classList.toggle('hidden')
                }}
                className={`px-4 py-2 rounded-lg transition flex items-center gap-1 ${supplierLocations.length > 0 ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-gray-200 text-gray-600'}`}
              >
                📍 {supplierLocations.length > 0 ? `${supplierLocations.length} متصل` : 'مواقع المجهزين'}
              </button>
              <button 
                onClick={() => {
                  setShowAddModal(true)
                  setNewDelivery({ order_id: '', driver_id: '', driver_name: '', driver_phone: '', pharmacy_name: '', pharmacy_address: '', delivery_notes: '' })
                  setOrderSearch('')
                  setSearchResults([])
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
              >
                إضافة توصيل
              </button>
            </>
          )}
        </div>
      </div>

      {user?.role !== 'captain' && (
        <div id="supplier-locations" className="mb-6 bg-white rounded-2xl shadow-lg p-6 border border-green-200">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-xl font-bold text-gray-800">📍 المواقع الحية</h3>
            <span className="text-sm text-gray-500">{supplierLocations.length} متصل</span>
          </div>
          {supplierLocations.length === 0 ? (
            <p className="text-gray-500 text-center py-4">لا توجد مواقع متاحة حالياً — المندوب أو المجهز لم يحدث موقعه بعد</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {supplierLocations.map((s) => {
                const roleLabel = s.role === 'captain' ? 'مندوب' : (s.role === 'drug_store' ? 'مذخر' : 'مجهز')
                return (
                  <div key={s.id} className={`rounded-xl p-4 border ${s.role === 'captain' ? 'bg-blue-50 border-blue-200' : 'bg-green-50 border-green-200'}`}>
                    <div className="flex items-center gap-2">
                      <span className={`inline-block w-2.5 h-2.5 rounded-full ${s.role === 'captain' ? 'bg-blue-500' : 'bg-green-500'}`}></span>
                      <p className="font-bold text-gray-900">{s.store_name || s.name}</p>
                      <span className="text-xs text-gray-500">({roleLabel})</span>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">
                      آخر تحديث: {s.location_updated_at ? new Date(s.location_updated_at).toLocaleString('ar') : '—'}
                    </p>
                    <a
                      href={`https://www.google.com/maps?q=${s.location_lat},${s.location_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block mt-2 px-3 py-1 bg-blue-600 text-white text-sm rounded-full hover:bg-blue-700 transition"
                    >
                      عرض على الخريطة
                    </a>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4">
        {deliveries.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            لا توجد توصيلات حالياً
          </div>
        ) : (
          deliveries.map((delivery) => {
            const status = formatStatus(delivery.status)
            return (
              <div key={delivery.id} className="bg-white p-6 rounded-xl shadow-md border border-gray-100 hover:shadow-lg transition">
                <div className="flex flex-col md:flex-row justify-between items-start gap-4">
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-gray-900 mb-2">
                      طلب #{delivery.order_id}
                    </h3>
                    <p className="text-sm text-gray-700 mb-1">
                      <span className="font-semibold">العميل:</span> {delivery.order?.customer_name || delivery.order?.client?.name || 'غير محدد'}
                    </p>
                    <p className="text-sm text-gray-700 mb-1">
                      <span className="font-semibold">المندوب:</span> {delivery.driver?.name || (delivery.driver_id ? delivery.driver_name : 'غير محدد')}
                    </p>
                    {delivery.pharmacy_name && (
                      <p className="text-sm text-gray-700 mb-1">
                        <span className="font-semibold">اسم الصيدلية:</span> {delivery.pharmacy_name}
                      </p>
                    )}
                    {(delivery.driver_phone || delivery.order?.customer_phone) && (
                      <p className="text-sm text-gray-700 mb-1">
                        <span className="font-semibold">جوال الصيدلية:</span>{' '}
                        <a href={`tel:${delivery.driver_phone || delivery.order?.customer_phone}`} className="text-blue-600 hover:underline">
                          {delivery.driver_phone || delivery.order?.customer_phone}
                        </a>
                      </p>
                    )}
                    {delivery.pharmacy_address && (
                      <p className="text-sm text-gray-700 mb-1">
                        <span className="font-semibold">عنوان الصيدلية:</span> {delivery.pharmacy_address}
                      </p>
                    )}
                    {delivery.delivery_notes && (
                      <p className="text-sm text-gray-600 mt-2">
                        <span className="font-semibold">ملاحظات:</span> {delivery.delivery_notes}
                      </p>
                    )}
                    {(delivery.status === 'accepted' || delivery.status === 'received' || delivery.status === 'delivered') && (
                      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-gray-600">
                        {delivery.assigned_at && <span className="px-2 py-1 bg-blue-50 rounded-full">عُيّن: {formatTime(delivery.assigned_at)}</span>}
                        {delivery.accepted_at && <span className="px-2 py-1 bg-indigo-50 rounded-full">قبل المندوب: {formatTime(delivery.accepted_at)}</span>}
                        {delivery.received_at && <span className="px-2 py-1 bg-orange-50 rounded-full">استلم المندوب: {formatTime(delivery.received_at)}</span>}
                        {delivery.delivered_at && <span className="px-2 py-1 bg-emerald-50 rounded-full">سُلّم: {formatTime(delivery.delivered_at)}</span>}
                      </div>
                    )}
                    {delivery.location_lat && delivery.location_lng && (user?.role === 'admin' || user?.role === 'drug_store') && delivery.status !== 'delivered' && (
                      <div className="mt-4 p-3 bg-gray-50 rounded-lg border border-gray-200">
                        <p className="text-xs text-gray-700 font-semibold mb-1">
                          آخر موقع للمندوب:
                        </p>
                        <p className="text-xs text-gray-600 mb-2">
                          {delivery.location_lat.toFixed(4)}, {delivery.location_lng.toFixed(4)}
                        </p>
                        <a 
                          href={`https://www.google.com/maps?q=${delivery.location_lat},${delivery.location_lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1 bg-green-600 text-white text-xs rounded-full hover:bg-green-700 transition"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          عرض على الخريطة
                        </a>
                        {delivery.location_updated_at && (
                          <p className="text-xs text-gray-500 mt-2">
                            تم التحديث: {new Date(delivery.location_updated_at).toLocaleString('ar')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-3">
                    <span className={`px-4 py-2 rounded-full text-sm font-bold ${status.color}`}>
                      {status.label}
                    </span>
                    <div className="flex gap-2">
                      {user?.role === 'captain' && delivery.status !== 'delivered' && (
                        <>
                          <button 
                            onClick={() => handleUpdateLocation(delivery.id)}
                            className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-semibold hover:bg-purple-700 transition"
                          >
                            تحديث الموقع
                          </button>
                          <button 
                            onClick={() => handleMarkDelivered(delivery.id)}
                            className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold hover:bg-green-700 transition"
                          >
                            تم التوصيل
                          </button>
                        </>
                      )}
                      {user?.role !== 'captain' && delivery.status !== 'delivered' && (
                        <>
                          <button 
                            onClick={() => { setSelectedDelivery(delivery); setSelectedCaptain('') }}
                            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition"
                          >
                            تعيين مندوب
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {showAddModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white p-6 rounded-xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-4 text-gray-900">إضافة توصيل جديد</h3>

            {/* Order search */}
            <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <label className="block text-sm font-semibold text-blue-800 mb-2">ابحث عن طلب</label>
              <div className="flex gap-2">
                <input 
                  type="text" 
                  value={orderSearch} 
                  onChange={(e) => setOrderSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchOrders()}
                  placeholder="رقم الطلب أو اسم العميل..."
                  className="flex-1 px-4 py-2 border border-blue-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                />
                <button 
                  type="button" 
                  onClick={searchOrders}
                  disabled={searchingOrder}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {searchingOrder ? '...' : 'بحث'}
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="mt-2 max-h-40 overflow-y-auto bg-white rounded-lg border border-blue-200 divide-y">
                  {searchResults.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => selectOrder(o)}
                      className="w-full text-right px-3 py-2 hover:bg-blue-50 text-sm flex justify-between"
                    >
                      <span className="font-semibold">طلب #{o.id}</span>
                      <span className="text-gray-600">{o.customer_name || o.client?.name || '—'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleAddDelivery} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">رقم الطلب</label>
                <input 
                  type="number" 
                  value={newDelivery.order_id} 
                  onChange={(e) => setNewDelivery({ ...newDelivery, order_id: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-gray-50"
                  required
                  readOnly
                />
              </div>
              {captains.length > 0 && (
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">اختيار مندوب</label>
                  <select 
                    value={newDelivery.driver_id} 
                    onChange={(e) => setNewDelivery({ ...newDelivery, driver_id: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">اختر مندوب</option>
                    {captains.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">اسم المستلم</label>
                  <input 
                    type="text" 
                    value={newDelivery.driver_name} 
                    onChange={(e) => setNewDelivery({ ...newDelivery, driver_name: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">رقم المستلم</label>
                  <input 
                    type="text" 
                    value={newDelivery.driver_phone} 
                    onChange={(e) => setNewDelivery({ ...newDelivery, driver_phone: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">اسم الصيدلية</label>
                <input 
                  type="text" 
                  value={newDelivery.pharmacy_name} 
                  onChange={(e) => setNewDelivery({ ...newDelivery, pharmacy_name: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">عنوان التوصيل</label>
                <textarea 
                  value={newDelivery.pharmacy_address} 
                  onChange={(e) => setNewDelivery({ ...newDelivery, pharmacy_address: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  rows={2}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">ملاحظات</label>
                <textarea 
                  value={newDelivery.delivery_notes} 
                  onChange={(e) => setNewDelivery({ ...newDelivery, delivery_notes: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  rows={2}
                />
              </div>
              <div className="flex gap-3 justify-end pt-2">
                <button 
                  type="button" 
                  onClick={() => { setShowAddModal(false); setOrderSearch(''); setSearchResults([]) }} 
                  className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-100 transition"
                >
                  إلغاء
                </button>
                <button type="submit" className="px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition">
                  إضافة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedDelivery && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white p-6 rounded-xl w-full max-w-lg shadow-2xl">
            <h3 className="text-xl font-bold mb-4 text-gray-900">تعيين مندوب للطلب #{selectedDelivery.order_id}</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">اختيار مندوب</label>
                <select 
                  value={selectedCaptain} 
                  onChange={(e) => setSelectedCaptain(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">اختر مندوب</option>
                  {captains.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="border-t border-gray-200 pt-4">
                <h4 className="font-semibold text-gray-800 mb-3">معلومات التوصيل</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-sm font-semibold text-gray-700 mb-1">اسم الصيدلية</label>
                    <input
                      type="text"
                      value={selectedDelivery.pharmacy_name || ''}
                      onChange={(e) => setSelectedDelivery({ ...selectedDelivery, pharmacy_name: e.target.value })}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">رقم الهاتف</label>
                    <input
                      type="text"
                      value={selectedDelivery.driver_phone || ''}
                      onChange={(e) => setSelectedDelivery({ ...selectedDelivery, driver_phone: e.target.value })}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">اسم المستلم</label>
                    <input
                      type="text"
                      value={selectedDelivery.driver_name || ''}
                      onChange={(e) => setSelectedDelivery({ ...selectedDelivery, driver_name: e.target.value })}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm font-semibold text-gray-700 mb-1">عنوان التوصيل</label>
                    <textarea
                      value={selectedDelivery.pharmacy_address || ''}
                      onChange={(e) => setSelectedDelivery({ ...selectedDelivery, pharmacy_address: e.target.value })}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      rows={2}
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <button 
                  type="button" 
                  onClick={() => { setSelectedDelivery(null); setSelectedCaptain('') }} 
                  className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-100 transition"
                >
                  إلغاء
                </button>
                <button 
                  onClick={() => handleAssignCaptain(selectedDelivery.id)} 
                  className="px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition"
                >
                  تعيين
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Delivery
