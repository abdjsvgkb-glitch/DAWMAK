import { useEffect, useState } from 'react'
import api from '../axios'
import { fmtIQD } from '../utils/money.js'

const SupplierDashboard = ({ user }) => {
  const isManager = user?.role === 'drug_store'
  const statusLabels = {
    pending: isManager ? 'بانتظار الاعتماد' : 'بانتظار المجهز',
    approved: isManager ? 'معتمدة — بانتظار المجهز' : 'معتمدة — بانتظار قبولك',
    accepted: 'مقبولة',
    rejected: 'مرفوضة',
    preparing: 'قيد التجهيز',
    completed: 'مكتملة',
    returned: 'مُرجعة',
  }
  const [orders, setOrders] = useState([])
  const [stats, setStats] = useState(null)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [error, setError] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [approveModal, setApproveModal] = useState(null)
  const [approveSupplierId, setApproveSupplierId] = useState('')
  const [teamSuppliers, setTeamSuppliers] = useState([])
  const [approving, setApproving] = useState(false)
  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      setError('')
      const [ordersResponse, statsResponse] = await Promise.all([
        api.get('/supplier/orders'),
        api.get('/supplier/stats'),
      ])
      setOrders(ordersResponse.data)
      setStats(statsResponse.data)
      setSelectedOrder((current) => {
        if (!current) return ordersResponse.data[0] || null
        return ordersResponse.data.find((order) => order.id === current.id) || ordersResponse.data[0] || null
      })
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل طلبات المجهز.')
    }
  }

  const acceptOrder = async (orderId) => {
    try {
      await api.patch(`/supplier/orders/${orderId}/accept`, {
        assigned_supplier_id: user?.id,
      })
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر قبول الطلبية.')
    }
  }

  const openApproveModal = async (order) => {
    setApproveSupplierId('')
    setApproveModal(order)
    try {
      const res = await api.get('/supplier/team-suppliers')
      const list = Array.isArray(res.data) ? res.data : (res.data?.users || res.data?.data || [])
      setTeamSuppliers(list)
    } catch (err) {
      setError('تعذر تحميل قائمة المجهزين.')
      setTeamSuppliers([])
    }
  }

  const approveOrder = async () => {
    if (!approveModal || !approveSupplierId) {
      setError('يرجى اختيار المجهز قبل الاعتماد.')
      return
    }
    try {
      setApproving(true)
      await api.patch(`/supplier/orders/${approveModal.id}/approve`, { supplier_id: approveSupplierId })
      setApproveModal(null)
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر اعتماد الطلبية.')
    } finally {
      setApproving(false)
    }
  }

  const rejectOrder = async (orderId) => {
    const note = window.prompt('أدخل سبب الرفض (اختياري)')
    if (note === null) return
    try {
      await api.patch(`/supplier/orders/${orderId}/reject`, { note })
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر رفض الطلبية.')
    }
  }

  const startOrder = async (orderId) => {
    try {
      await api.patch(`/supplier/orders/${orderId}/start`)
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر بدء التجهيز.')
    }
  }

  const completeOrder = async (orderId) => {
    try {
      await api.patch(`/supplier/orders/${orderId}/complete`)
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر إكمال الطلبية.')
    }
  }

  const toggleItem = async (itemId) => {
    await api.patch(`/supplier/order-items/${itemId}/toggle`)
    await fetchData()
  }

  const returnOrder = async (orderId) => {
    const note = window.prompt('أدخل سبب الإرجاع أو الملاحظة:') || ''
    if (note === null) return
    try {
      await api.patch(`/supplier/orders/${orderId}/return`, { note })
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر إرجاع الطلبية.')
    }
  }

  const [locationUpdating, setLocationUpdating] = useState(false)
  const [locationMsg, setLocationMsg] = useState('')

  const updateLocation = () => {
    if (!navigator.geolocation) {
      setLocationMsg('المتصفح لا يدعم تحديد الموقع')
      return
    }
    setLocationUpdating(true)
    setLocationMsg('جاري الحصول على الموقع...')
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          setLocationMsg('جاري إرسال الموقع...')
          await api.post('/supplier/update-location', {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          })
          setLocationMsg('✅ تم تحديث الموقع')
          setTimeout(() => setLocationMsg(''), 3000)
        } catch (err) {
          setLocationMsg('❌ فشل إرسال الموقع')
          console.error(err)
        } finally {
          setLocationUpdating(false)
        }
      },
      (err) => {
        setLocationMsg('❌ فشل الحصول على الموقع - سماح بالوصول للموقع')
        console.error(err)
        setLocationUpdating(false)
      },
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }

  const saveNote = async (orderId) => {
    try {
      await api.patch(`/supplier/orders/${orderId}/note`, { note: noteDraft })
      await fetchData()
      setNoteDraft('')
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر حفظ الملاحظة.')
    }
  }

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">طلبات التجهيز</h1>
          <p className="text-gray-500">كل طلبية يرسلها الكاشير تظهر هنا للمجهز المحدد.</p>
        </div>
        <div className="flex items-center gap-2">
          {locationMsg && (
            <span className="text-sm font-semibold px-3 py-1 rounded-lg bg-green-50 text-green-700 border border-green-200">
              {locationMsg}
            </span>
          )}
          <button
            onClick={updateLocation}
            disabled={locationUpdating}
            className="px-4 py-2 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-lg font-bold hover:shadow-lg disabled:opacity-50 flex items-center gap-2"
          >
            📍 {locationUpdating ? 'جاري التحديث...' : 'تحديث موقعي'}
          </button>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Metric label="طلبيات نشطة" value={stats?.active_count ?? 0} />
        <Metric label="طلبيات مكتملة" value={stats?.completed_count ?? 0} />
        <Metric label="الحالة الحالية" value={stats?.has_active_order ? 'مشغول بطلبية' : 'لا توجد طلبية نشطة'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl shadow-lg p-4">
          <h2 className="text-xl font-bold text-gray-800 mb-4">الطلبيات</h2>
          <div className="space-y-3">
            {orders.map((order) => (
              <button
                key={order.id}
                onClick={() => setSelectedOrder(order)}
                className={`w-full text-right p-4 rounded-xl border-2 ${selectedOrder?.id === order.id ? 'border-yellow-500 bg-yellow-50' : 'border-gray-200 hover:border-yellow-300'}`}
              >
                <p className="font-bold text-gray-900">طلبية #{order.id}</p>
                <p className="text-sm text-gray-600">الكاشير: {order.cashier?.name || order.pharmacy?.name || 'غير محدد'}</p>
                <p className="text-sm text-gray-600">الحالة: {statusLabels[order.status] || order.status}</p>
                <p className="font-bold text-gray-800 mt-1">{fmtIQD(order.total_amount)}</p>
              </button>
            ))}
            {orders.length === 0 && <p className="text-gray-500 text-center py-8">لا توجد طلبيات حالياً.</p>}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl shadow-lg p-6">
          {selectedOrder ? (
            <>
              {(() => {
                const orderItems = selectedOrder.order_items || selectedOrder.orderItems || []
                const orderEvents = selectedOrder.events || selectedOrder.events || []
                return (
                  <>
                    <div className="flex flex-wrap justify-between gap-3 mb-4">
                      <div>
                        <h2 className="text-2xl font-bold text-gray-900">تفاصيل الطلبية #{selectedOrder.id}</h2>
                        <p className="text-gray-600">الحالة: {statusLabels[selectedOrder.status] || selectedOrder.status}</p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        {selectedOrder.status === 'pending' && (
                          <>
                            {isManager ? (
                              <button
                                onClick={() => openApproveModal(selectedOrder)}
                                className="px-4 py-2 bg-violet-600 text-white rounded-lg font-bold hover:bg-violet-700"
                              >
                                اعتماد الطلب وتحديد المجهز
                              </button>
                            ) : (
                              <button
                                onClick={() => acceptOrder(selectedOrder.id)}
                                className="px-4 py-2 bg-green-600 text-white rounded-lg font-bold hover:bg-green-700"
                              >
                                قبول الطلبية
                              </button>
                            )}
                            <button onClick={() => rejectOrder(selectedOrder.id)} className="px-4 py-2 bg-red-600 text-white rounded-lg font-bold hover:bg-red-700">رفض الطلبية</button>
                          </>
                        )}
                        {selectedOrder.status === 'approved' && !isManager && (
                          <>
                            <button
                              onClick={() => acceptOrder(selectedOrder.id)}
                              className="px-4 py-2 bg-green-600 text-white rounded-lg font-bold hover:bg-green-700"
                            >
                              قبول الطلبية
                            </button>
                            <button onClick={() => rejectOrder(selectedOrder.id)} className="px-4 py-2 bg-red-600 text-white rounded-lg font-bold hover:bg-red-700">اعتذار (رفض)</button>
                          </>
                        )}
                        {selectedOrder.status === 'accepted' && (
                          <button onClick={() => startOrder(selectedOrder.id)} className="px-4 py-2 bg-yellow-500 text-gray-900 rounded-lg font-bold">بدء التجهيز</button>
                        )}
                        {selectedOrder.status === 'preparing' && (
                          <button onClick={() => completeOrder(selectedOrder.id)} className="px-4 py-2 bg-green-600 text-white rounded-lg font-bold">تم التجهيز</button>
                        )}
                        {['accepted', 'preparing'].includes(selectedOrder.status) && (
                          <button onClick={() => returnOrder(selectedOrder.id)} className="px-4 py-2 bg-red-600 text-white rounded-lg font-bold">إرجاع الطلبية</button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                        <div className="bg-gray-50 rounded-2xl p-4">
                          <p className="text-sm text-gray-500">رقم العميل</p>
                          <p className="font-semibold text-gray-900">{selectedOrder.customer_phone || '-'}</p>
                        </div>
                        <div className="bg-gray-50 rounded-2xl p-4">
                          <p className="text-sm text-gray-500">الموقع</p>
                          <p className="font-semibold text-gray-900">{selectedOrder.customer_location || '-'}</p>
                          {selectedOrder.customer_coords && (
                            <a href={`https://www.google.com/maps?q=${encodeURIComponent(selectedOrder.customer_coords)}`} target="_blank" rel="noopener noreferrer"
                              className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:text-amber-900">
                              📍 الموقع الحالي للصيدلية — عرض على الخريطة
                            </a>
                          )}
                        </div>
                      </div>
                      {orderItems.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => toggleItem(item.id)}
                          className={`w-full flex items-center justify-between p-4 rounded-xl border-2 ${item.is_prepared ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:border-yellow-300'}`}
                        >
                          <div className="text-right">
                            <p className="font-bold text-gray-900">{item.product?.name}</p>
                            <p className="text-sm text-gray-600">الكمية: {item.quantity}</p>
                          </div>
                          <span className="font-bold">{item.is_prepared ? 'مجهزة' : 'غير مجهزة'}</span>
                        </button>
                      ))}
                    </div>

                    <div className="mt-6 border-t pt-4 space-y-4">
                      <div>
                        <h3 className="font-bold text-gray-900 mb-2">ملاحظة المجهز</h3>
                        <textarea
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="اكتب ملاحظة مثل: غير موجود، تالف، أو يحتاج تعديل..."
                          className="w-full p-3 border border-gray-300 rounded-lg"
                        />
                        <div className="flex justify-end mt-2">
                          <button onClick={() => saveNote(selectedOrder.id)} className="px-4 py-2 bg-gray-900 text-white rounded-lg font-bold">حفظ الملاحظة</button>
                        </div>
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 mb-3">سجل الطلبية</h3>
                        <div className="space-y-2">
                          {orderEvents.map((event) => (
                            <div key={event.id} className="text-sm bg-gray-50 rounded-lg p-3">
                              <p className="font-semibold">{event.note || event.event_type}</p>
                              <p className="text-gray-500">{event.user?.name} - {new Date(event.created_at).toLocaleString()}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )
              })()}
            </>
          ) : (
            <p className="text-center py-12 text-gray-500">اختر طلبية لعرض التفاصيل.</p>
          )}
        </div>
      </div>

      {approveModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setApproveModal(null)}>
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-gray-900 mb-1">اعتماد الطلبية #{approveModal.id}</h3>
            <p className="text-sm text-gray-600 mb-4">اختر المجهز من فريقك لتنفيذ الطلبية — تصل إليه لتأكيد القبول ثم التجهيز.</p>
            <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
              <div className="bg-gray-50 rounded-xl p-3">
                <p className="text-gray-500 text-xs">الصيدلية</p>
                <p className="font-bold">{approveModal.customer_name || approveModal.pharmacy?.name || '-'}</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-3">
                <p className="text-gray-500 text-xs">الجوال</p>
                <p className="font-bold" dir="ltr">{approveModal.customer_phone || '-'}</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-3 col-span-2">
                <p className="text-gray-500 text-xs">العنوان</p>
                <p className="font-bold">{approveModal.customer_location || '-'}</p>
                {approveModal.customer_coords && (
                  <a href={`https://www.google.com/maps?q=${encodeURIComponent(approveModal.customer_coords)}`} target="_blank" rel="noopener noreferrer"
                    className="text-amber-700 font-bold text-xs hover:underline">
                    📍 الموقع الحالي للصيدلية — عرض على الخريطة
                  </a>
                )}
              </div>
            </div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5">المجهز</label>
            <select
              value={approveSupplierId}
              onChange={(e) => setApproveSupplierId(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent mb-4"
            >
              <option value="">اختر المجهز...</option>
              {teamSuppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.store_name || s.name}</option>
              ))}
            </select>
            {teamSuppliers.length === 0 && (
              <p className="text-sm text-red-600 mb-4">لا يوجد مجهزون في فريقك — أضف حساب مجهز مرتبطاً بمذخرك أولاً من لوحة المستخدمين.</p>
            )}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setApproveModal(null)} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-bold">إلغاء</button>
              <button onClick={approveOrder} disabled={approving || !approveSupplierId} className="px-4 py-2 bg-violet-600 text-white rounded-lg font-bold disabled:opacity-50">
                {approving ? 'جاري الاعتماد...' : 'اعتماد الطلبية'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const Metric = ({ label, value }) => (
  <div className="bg-white rounded-2xl shadow p-4">
    <p className="text-sm text-gray-500">{label}</p>
    <p className="text-2xl font-black text-gray-900">{value}</p>
  </div>
)

export default SupplierDashboard
