import { useState, useEffect } from 'react'
import axios from '../axios.js'

function HistoryLogs() {
  const [orders, setOrders] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const res = await axios.get('/orders')
        setOrders(res.data)
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchOrders()
  }, [])

  const allEvents = orders.flatMap(order =>
    (order.events || []).map(event => ({
      ...event,
      order_id: order.id,
      order_number: order.order_number || order.id,
      pharmacy_name: order.pharmacy?.name,
      total_amount: order.total_amount,
    }))
  )

  const filteredEvents = allEvents.filter(event => {
    if (!searchQuery) return true
    const q = searchQuery.toLowerCase()
    return (
      (event.note || '').toLowerCase().includes(q) ||
      (event.user?.name || '').toLowerCase().includes(q) ||
      String(event.order_number || '').includes(q) ||
      (event.event_type || '').toLowerCase().includes(q)
    )
  })

  const getDateLabel = (dateStr) => {
    if (!dateStr) return 'أخرى'
    const now = new Date()
    const date = new Date(dateStr)
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    const target = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    const diffTime = today - target
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
    if (diffDays === 0) return 'اليوم'
    if (diffDays === 1) return 'أمس'
    return 'سابق'
  }

  const grouped = {}
  filteredEvents.forEach(event => {
    const label = getDateLabel(event.created_at)
    if (!grouped[label]) grouped[label] = []
    grouped[label].push(event)
  })

  const groupOrder = ['اليوم', 'أمس', 'سابق']
  const sortedGroups = groupOrder.filter(g => grouped[g]).map(g => ({ label: g, events: grouped[g] }))

  const getEventIcon = (type) => {
    switch (type) {
      case 'created': return (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      )
      case 'status_changed': return (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
        </svg>
      )
      case 'note_added': return (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
        </svg>
      )
      default: return (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      )
    }
  }

  const getEventColor = (type) => {
    switch (type) {
      case 'created': return 'bg-green-100 text-green-600 border-green-200'
      case 'status_changed': return 'bg-blue-100 text-blue-600 border-blue-200'
      case 'note_added': return 'bg-yellow-100 text-yellow-600 border-yellow-200'
      default: return 'bg-gray-100 text-gray-600 border-gray-200'
    }
  }

  const formatDate = (dateStr) => {
    if (!dateStr) return ''
    const d = new Date(dateStr)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const hours = String(d.getHours()).padStart(2, '0')
    const minutes = String(d.getMinutes()).padStart(2, '0')
    return `${year}-${month}-${day} ${hours}:${minutes}`
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <span className="text-gray-500 font-semibold">جارٍ تحميل السجل...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-black text-gray-900 mb-2">السجل</h1>
        <p className="text-gray-500">سجل جميع العمليات والأنشطة على الطلبات</p>
      </div>

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="relative flex-1">
          <svg className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث في السجل..."
            className="w-full pl-12 pr-14 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:border-yellow-500 focus:ring-2 focus:ring-yellow-500/20 transition-all"
          />
        </div>
      </div>

      <div className="space-y-8">
        {sortedGroups.map((group) => (
          <div key={group.label}>
            <div className="flex items-center gap-3 mb-4">
              <div className={`px-4 py-1.5 rounded-full text-sm font-bold ${
                group.label === 'اليوم'
                  ? 'bg-yellow-100 text-yellow-700'
                  : group.label === 'أمس'
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-700'
              }`}>
                {group.label}
              </div>
              <div className="flex-1 h-px bg-gray-200"></div>
            </div>

            <div className="space-y-3">
              {group.events.map((event, idx) => (
                <div key={event.id || idx} className="bg-white border border-gray-200 rounded-2xl shadow-sm p-5 hover:shadow-md transition-all">
                  <div className="flex items-start gap-4">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${getEventColor(event.event_type)}`}>
                      {getEventIcon(event.event_type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-gray-900 font-bold">{event.user?.name || 'غير معروف'}</span>
                        <span className="text-gray-400">•</span>
                        <span className="text-gray-500 text-sm">طلب #{event.order_number}</span>
                        {event.pharmacy_name && (
                          <>
                            <span className="text-gray-400">•</span>
                            <span className="text-gray-500 text-sm">{event.pharmacy_name}</span>
                          </>
                        )}
                      </div>
                      <p className="text-gray-700 mt-1">{event.note || event.event_type}</p>
                      <p className="text-gray-400 text-xs mt-1">{formatDate(event.created_at)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

        {filteredEvents.length === 0 && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-12 text-center">
            <svg className="w-16 h-16 mx-auto text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <p className="text-gray-500 font-semibold text-lg">لا توجد أحداث في السجل</p>
            <p className="text-gray-400 text-sm mt-1">لم يتم العثور على أحداث تطابق بحثك</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default HistoryLogs
