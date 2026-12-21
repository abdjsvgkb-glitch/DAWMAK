import { useState, useEffect, useCallback } from 'react';
import axios from '../axios.js';

const statusLabels = {
  pending: 'قيد الانتظار',
  assigned: 'بانتظار موافقتك',
  accepted: 'قبلتها — بانتظار الاستلام',
  received: 'استلمت الطلب — قيد التوصيل',
  delivered: 'تم التسليم',
  declined: 'مرفوضة',
}

function CaptainPortal({ user }) {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [error, setError] = useState('');
  const [locationUpdating, setLocationUpdating] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchDeliveries = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      setError('');
      const response = await axios.get('/deliveries/my-deliveries');
      setDeliveries(response.data);
    } catch (err) {
      console.error('Error fetching deliveries', err);
      setError(err.response?.data?.message || 'تعذر تحميل الطلبيات. سجل خروجاً ثم ادخل بحساب المندوب.');
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  const broadcastLocation = useCallback(async () => {
    const active = deliveries.filter(d => d.status === 'accepted' || d.status === 'received');
    if (active.length === 0) return;
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        for (const d of active) {
          try {
            await axios.post(`/deliveries/${d.id}/update-location`, { lat, lng });
          } catch (err) {
            console.error('Failed to broadcast delivery location', err);
          }
        }
        try {
          await axios.post('/supplier/update-location', { lat, lng });
        } catch (err) {
          console.error('Failed to update own location', err);
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [deliveries]);

  const updateLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationStatus('المتصفح لا يدعم تحديد الموقع')
      return
    }
    setLocationUpdating(true)
    setLocationStatus('جلب الموقع...')
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setLocationStatus(`إرسال الموقع... (${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)})`)
        try {
          await axios.post('/supplier/update-location', {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          })
          setLocationStatus('✓ تم تحديث الموقع')
        } catch (err) {
          setLocationStatus('✗ فشل إرسال الموقع')
          console.error('Failed to update location:', err)
        } finally {
          setLocationUpdating(false)
        }
      },
      (err) => {
        setLocationUpdating(false)
        setLocationStatus('✗ فشل الحصول على الموقع - تأكد من تفعيل GPS')
        console.error('Geolocation error:', err)
      },
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }, [])

  useEffect(() => {
    fetchDeliveries();
  }, [fetchDeliveries]);

  // بث الموقع تلقائياً كل 10 ثوانٍ أثناء التوصيل النشط
  useEffect(() => {
    broadcastLocation();
    const interval = setInterval(broadcastLocation, 10000);
    return () => clearInterval(interval);
  }, [broadcastLocation]);

  // تحديث قائمة التوصيلات دورياً لاستقبال التكليفات الجديدة
  useEffect(() => {
    const interval = setInterval(() => fetchDeliveries(false), 20000);
    return () => clearInterval(interval);
  }, [fetchDeliveries]);

  const runAction = async (fn, successMsg) => {
    setActionLoading(true);
    try {
      await fn();
      alert(successMsg);
      await fetchDeliveries();
      setSelectedDelivery(null);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'فشلت العملية');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAccept = (deliveryId) => runAction(
    () => axios.post(`/deliveries/${deliveryId}/accept`),
    'تمت الموافقة على التوصيلة'
  );

  const handleDecline = (deliveryId) => {
    if (!confirm('هل تريد رفض هذه التوصيلة؟')) return;
    runAction(
      () => axios.post(`/deliveries/${deliveryId}/decline`),
      'تم رفض التوصيلة'
    );
  };

  const handleReceive = (deliveryId) => runAction(
    () => axios.post(`/deliveries/${deliveryId}/receive`),
    'تم تسجيل استلام الطلب — سيظهر موقعك للصيدلية الآن'
  );

  const handleMarkDelivered = (deliveryId) => {
    if (!confirm('تأكيد إتمام التسليم؟')) return;
    runAction(
      () => axios.post(`/deliveries/${deliveryId}/mark-delivered`),
      'تم التسليم بنجاح!'
    );
  };

  const statusColors = (status) => {
    if (status === 'delivered') return 'bg-green-100 text-green-700';
    if (status === 'received') return 'bg-orange-100 text-orange-700';
    if (status === 'accepted') return 'bg-blue-100 text-blue-700';
    if (status === 'declined') return 'bg-red-100 text-red-700';
    if (status === 'assigned') return 'bg-yellow-100 text-yellow-700';
    return 'bg-yellow-100 text-yellow-700';
  }

  const actionButtons = (delivery) => {
    if (delivery.status === 'assigned') {
      return (
        <div className="flex gap-2">
          <button
            onClick={() => handleAccept(delivery.id)}
            disabled={actionLoading}
            className="flex-1 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-lg font-bold disabled:opacity-50"
          >
            ✓ موافقة
          </button>
          <button
            onClick={() => handleDecline(delivery.id)}
            disabled={actionLoading}
            className="px-4 py-2.5 bg-red-50 text-red-600 border border-red-200 rounded-lg font-bold disabled:opacity-50"
          >
            رفض
          </button>
        </div>
      );
    }
    if (delivery.status === 'accepted') {
      return (
        <button
          onClick={() => handleReceive(delivery.id)}
          disabled={actionLoading}
          className="flex-1 py-2.5 bg-gradient-to-r from-yellow-500 to-amber-500 text-white rounded-lg font-bold disabled:opacity-50"
        >
          📦 استلمت الطلب
        </button>
      );
    }
    if (delivery.status === 'received') {
      return (
        <button
          onClick={() => handleMarkDelivered(delivery.id)}
          disabled={actionLoading}
          className="flex-1 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-lg font-bold disabled:opacity-50"
        >
          ✅ تم التسليم
        </button>
      );
    }
    return null;
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-black text-gray-900">Captain Portal</h1>
          <p className="text-gray-500">إدارة التوصيلات</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={updateLocation}
            disabled={locationUpdating}
            className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center gap-1"
          >
            {locationUpdating ? 'جاري التحديث...' : '📍 تحديث موقعي'}
          </button>
          <span className={`inline-block w-3 h-3 rounded-full ${locationUpdating ? 'bg-yellow-500 animate-pulse' : locationStatus.includes('✓') ? 'bg-green-500' : locationStatus ? 'bg-red-500' : 'bg-gray-400'}`}></span>
          <span className="p-2 bg-gray-100 border border-gray-200 rounded-lg text-gray-700 font-semibold">
            {user?.name || 'المندوب'}
          </span>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>}
      {locationStatus && (
        <div className={`mb-4 rounded-lg border p-3 text-sm ${locationStatus.includes('✓') ? 'border-green-200 bg-green-50 text-green-700' : locationStatus.includes('✗') ? 'border-red-200 bg-red-50 text-red-700' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>
          {locationStatus}
        </div>
      )}

      {loading && (
        <div className="text-center py-8">
          <div className="w-8 h-8 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
          <p className="text-gray-500">جارٍ التحميل...</p>
        </div>
      )}

      {selectedDelivery && (
        <div className="mb-6 bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <div className="flex justify-between items-start mb-4">
            <h3 className="text-xl font-bold">تفاصيل الطلب #{selectedDelivery.order?.id}</h3>
            <button
              onClick={() => setSelectedDelivery(null)}
              className="p-2 text-gray-500 hover:text-gray-700"
            >
              ✕
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-gray-500 text-sm">الحالة</p>
              <p className="font-semibold">{statusLabels[selectedDelivery.status] || selectedDelivery.status}</p>
            </div>
            <div>
              <p className="text-gray-500 text-sm">تاريخ التعيين</p>
              <p className="font-semibold">{selectedDelivery.assigned_at || '—'}</p>
            </div>
            <div>
              <p className="text-gray-500 text-sm">تاريخ الاستلام</p>
              <p className="font-semibold">{selectedDelivery.received_at || '—'}</p>
            </div>
          </div>
          {selectedDelivery.pharmacy_name && (
            <div className="mt-4 pt-4 border-t border-gray-200">
              <p className="text-gray-500 text-sm">الوجهة: الصيدلية</p>
              <p className="font-semibold">{selectedDelivery.pharmacy_name}</p>
              {selectedDelivery.pharmacy_address && (
                <p className="text-gray-600 text-sm">{selectedDelivery.pharmacy_address}</p>
              )}
              {(selectedDelivery.driver_phone || selectedDelivery.order?.customer_phone) && (
                <a href={`tel:${selectedDelivery.driver_phone || selectedDelivery.order?.customer_phone}`} className="text-blue-600 font-semibold text-sm hover:underline">
                  📞 {selectedDelivery.driver_phone || selectedDelivery.order?.customer_phone}
                </a>
              )}
            </div>
          )}
          {(selectedDelivery.order?.customer_location || selectedDelivery.order?.customer_coords) && (
            <div className="mt-4 pt-4 border-t border-gray-200 bg-gray-50/60 rounded-xl p-3">
              <p className="text-gray-500 text-sm">📍 وجهة التوصيل</p>
              <p className="font-semibold">{selectedDelivery.order?.customer_location || '—'}</p>
              {selectedDelivery.order?.customer_coords && (
                <a
                  href={`https://www.google.com/maps?q=${encodeURIComponent(selectedDelivery.order.customer_coords)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 font-semibold text-sm hover:underline mt-1"
                >
                  📍 موقع الصيدلية على الخريطة
                </a>
              )}
            </div>
          )}
          <div className="mt-4 pt-4 border-t border-gray-200">{actionButtons(selectedDelivery)}</div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {deliveries.map(delivery => (
          <div
            key={delivery.id}
            className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 hover:shadow-lg transition-all"
          >
            <div className="flex justify-between items-start mb-3">
              <div>
                <h3 className="font-bold text-lg">Order #{delivery.order?.id}</h3>
                <span className={`inline-block px-3 py-1 text-sm font-bold rounded-full ${statusColors(delivery.status)}`}>
                  {statusLabels[delivery.status] || delivery.status}
                </span>
              </div>
            </div>

            <div className="space-y-2 text-sm text-gray-600 mb-4">
              {delivery.order?.client && (
                <p>👤 {delivery.order.client.name}</p>
              )}
              <p>💰 ${parseFloat(delivery.order?.total_amount || 0).toFixed(2)}</p>
              <p>📅 {delivery.assigned_at}</p>
              {delivery.pharmacy_name && (
                <p>🏥 {delivery.pharmacy_name}{delivery.pharmacy_address ? ` — ${delivery.pharmacy_address}` : ''}</p>
              )}
              {(delivery.driver_phone || delivery.order?.customer_phone) && (
                <p className="text-blue-600 font-semibold">
                  📞 <a href={`tel:${delivery.driver_phone || delivery.order?.customer_phone}`} className="hover:underline">{delivery.driver_phone || delivery.order?.customer_phone}</a>
                </p>
              )}
              {(delivery.order?.customer_location || delivery.pharmacy_address) && (
                <p>📍 {delivery.order?.customer_location || delivery.pharmacy_address}</p>
              )}
              {delivery.order?.customer_coords && (
                <a
                  href={`https://www.google.com/maps?q=${encodeURIComponent(delivery.order.customer_coords)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                >
                  📍 موقع الصيدلية على الخريطة
                </a>
              )}
            </div>

            <div className="flex gap-2">
              {actionButtons(delivery)}
              <button
                onClick={() => setSelectedDelivery(delivery)}
                className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg font-semibold hover:bg-gray-200"
              >
                التفاصيل
              </button>
            </div>
          </div>
        ))}
      </div>

      {deliveries.length === 0 && !loading && (
        <div className="text-center py-12 text-gray-500">
          <p className="text-lg font-semibold mb-2">لا توجد توصيلات</p>
          <p className="text-sm">أنت تمام! لا يوجد طلبات مطلوبة</p>
        </div>
      )}
    </div>
  );
}

export default CaptainPortal;