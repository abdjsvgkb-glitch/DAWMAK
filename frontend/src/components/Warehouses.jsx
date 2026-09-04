import { useState, useEffect, Fragment } from 'react'
import axios from '../axios.js'

function Warehouses() {
  const [warehouses, setWarehouses] = useState([])
  const [movements, setMovements] = useState([])
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState('list')
  const [showAddModal, setShowAddModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(null)
  const [formData, setFormData] = useState({ name: '', location: '', description: '', is_active: true })

  const [activeWarehouse, setActiveWarehouse] = useState(null)
  const [stock, setStock] = useState([])
  const [stockLoading, setStockLoading] = useState(false)
  const [receiveModal, setReceiveModal] = useState(false)
  const [transferModal, setTransferModal] = useState(false)
  const [receiveForm, setReceiveForm] = useState({ product_id: '', batch_number: '', quantity: '', expiry_date: '', barcode: '', note: '' })
  const [transferForm, setTransferForm] = useState({ product_id: '', to_warehouse_id: '', quantity: '', batch_number: '', note: '' })
  const [products, setProducts] = useState([])

  const fetchAll = async () => {
    setLoading(true)
    try {
      const [whRes, movRes, prodRes] = await Promise.all([
        axios.get('/warehouses/stock/overview'),
        axios.get('/warehouse-stock/movements', { params: { limit: 100 } }),
        axios.get('/bonus/products'),
      ])
      setWarehouses(whRes.data || [])
      setMovements(movRes.data || [])
      setProducts(prodRes.data || [])
    } catch (err) {
      console.error(err)
      try {
        const whRes = await axios.get('/warehouses')
        setWarehouses(whRes.data || [])
      } catch (e) { console.error(e) }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchAll() }, [])

  const openWarehouse = async (wh) => {
    setActiveWarehouse(wh)
    setStockLoading(true)
    try {
      const res = await axios.get(`/warehouse-stock/${wh.id}`)
      setStock(res.data.stock || [])
    } catch (err) {
      console.error(err)
      setStock([])
    } finally {
      setStockLoading(false)
    }
    setTab('stock')
  }

  const handleAddSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.post('/warehouses', formData)
      setShowAddModal(false)
      setFormData({ name: '', location: '', description: '', is_active: true })
      fetchAll()
    } catch (err) { console.error(err) }
  }

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.put(`/warehouses/${showEditModal.id}`, formData)
      setShowEditModal(null)
      setFormData({ name: '', location: '', description: '', is_active: true })
      fetchAll()
    } catch (err) { console.error(err) }
  }

  const handleDelete = async (id) => {
    if (!confirm('هل تريد حذف هذا المخزن؟ سيتم إلغاء ربط مخزونه.')) return
    try {
      await axios.delete(`/warehouses/${id}`)
      fetchAll()
    } catch (err) { console.error(err) }
  }

  const handleReceive = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`/warehouse-stock/${activeWarehouse.id}/receive`, {
        ...receiveForm,
        quantity: parseInt(receiveForm.quantity),
      })
      setReceiveModal(false)
      setReceiveForm({ product_id: '', batch_number: '', quantity: '', expiry_date: '', barcode: '', note: '' })
      fetchAll()
      openWarehouse(activeWarehouse)
    } catch (err) { console.error(err) }
  }

  const handleTransfer = async (e) => {
    e.preventDefault()
    try {
      await axios.post('/warehouse-stock/transfer', {
        ...transferForm,
        quantity: parseInt(transferForm.quantity),
        from_warehouse_id: activeWarehouse.id,
      })
      setTransferModal(false)
      setTransferForm({ product_id: '', to_warehouse_id: '', quantity: '', batch_number: '', note: '' })
      fetchAll()
      openWarehouse(activeWarehouse)
    } catch (err) { console.error(err) }
  }

  const productName = (id) => {
    const p = products.find((x) => x.id === id)
    return p ? p.name : `#${id}`
  }

  const warehouseName = (id) => {
    const w = warehouses.find((x) => x.id === id)
    return w ? w.name : `#${id}`
  }

  const moveIcon = (type) => (type === 'in' || type === 'transfer_in') ? '→ داخلي' : '← خارجي'

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white mb-1">المخازن</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">إدارة المخازن والمخزون والاستلام والتحويلات</p>
        </div>
        <button onClick={() => setShowAddModal(true)} className="btn-success btn-md">
          + مخزن جديد
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-yellow-500 to-amber-600 p-5 rounded-2xl shadow-sm">
          <p className="text-sm font-bold text-gray-900/70 mb-1">إجمالي المخازن</p>
          <p className="text-3xl font-black text-gray-900">{warehouses.length}</p>
        </div>
        <div className="bg-white border border-gray-200 dark:border-gray-800 p-5 rounded-2xl shadow-sm">
          <p className="text-sm font-bold text-gray-500 dark:text-gray-400 mb-1">إجمالي وحدات المخزون</p>
          <p className="text-3xl font-black text-gray-900 dark:text-white">
            {warehouses.reduce((s, w) => s + (w.total_quantity || 0), 0)}
          </p>
        </div>
        <div className="bg-white border border-gray-200 dark:border-gray-800 p-5 rounded-2xl shadow-sm">
          <p className="text-sm font-bold text-gray-500 dark:text-gray-400 mb-1">حركات المخزون</p>
          <p className="text-3xl font-black text-gray-900 dark:text-white">{movements.length}</p>
        </div>
      </div>

      <div className="flex gap-2 border-b border-gray-200 dark:border-gray-700">
        {[
          ['list', 'المخازن'],
          ['stock', 'المخزون'],
          ['movements', 'الحركات'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => { setTab(key); if (key === 'list') setActiveWarehouse(null) }}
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
          <div className="w-8 h-8 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        </div>
      )}

      {!loading && tab === 'list' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {warehouses.map((warehouse) => (
            <div key={warehouse.id} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-6 rounded-2xl shadow-sm hover:shadow-md transition-all">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-xl font-bold text-gray-900 dark:text-white">{warehouse.name}</h3>
                  <p className="text-gray-500 dark:text-gray-400 text-sm">{warehouse.location || 'بدون موقع'}</p>
                  {warehouse.description && (
                    <p className="text-gray-400 text-xs mt-1">{warehouse.description}</p>
                  )}
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${warehouse.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}>
                  {warehouse.is_active ? 'نشط' : 'متوقف'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 mb-4">
                <div className="bg-gray-50 dark:bg-gray-900 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 font-semibold mb-1">المنتجات</p>
                  <p className="text-lg font-bold text-gray-900 dark:text-white">{warehouse.total_products || 0}</p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-900 p-3 rounded-xl">
                  <p className="text-xs text-gray-500 font-semibold mb-1">الوحدات</p>
                  <p className="text-lg font-bold text-gray-900 dark:text-white">{warehouse.total_quantity || 0}</p>
                </div>
              </div>

              <div className="flex gap-2">
                <button onClick={() => openWarehouse(warehouse)} className="flex-1 px-4 py-2 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300 rounded-xl text-sm font-semibold hover:bg-yellow-200">المخزون</button>
                <button onClick={() => { setShowEditModal(warehouse); setFormData({ name: warehouse.name, location: warehouse.location || '', description: warehouse.description || '', is_active: !!warehouse.is_active }) }} className="px-4 py-2 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 rounded-xl text-sm font-semibold hover:bg-blue-200">تعديل</button>
                <button onClick={() => handleDelete(warehouse.id)} className="px-4 py-2 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 rounded-xl text-sm font-semibold hover:bg-red-200">حذف</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && tab === 'stock' && (
        <div>
          {!activeWarehouse ? (
            <div className="card card-pad text-center py-14 text-gray-500 dark:text-gray-400 font-semibold">
              اختر مخزنًا لعرض مخزونه
            </div>
          ) : stockLoading ? (
            <div className="text-center py-12">
              <div className="w-8 h-8 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black text-gray-900 dark:text-white">{activeWarehouse.name} — المخزون</h2>
                  <p className="text-sm text-gray-500">{stock.length} منتج، {stock.reduce((s, p) => s + p.total_quantity, 0)} وحدة</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setReceiveModal(true)} className="btn-success btn-md">استلام مخزون</button>
                  <button onClick={() => setTransferModal(true)} className="btn-outline btn-md">تحويل</button>
                </div>
              </div>

              <div className="card card-pad overflow-hidden">
                {stock.length === 0 ? (
                  <div className="text-center py-12 text-gray-500 dark:text-gray-400 font-semibold">
                    لا يوجد مخزون في هذا المخزن. استلم مخزونًا للبدء.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-200 dark:border-gray-700 text-right text-gray-500 dark:text-gray-400">
                          <th className="py-2 pr-4 font-semibold">المنتج</th>
                          <th className="py-2 pr-4 font-semibold">الإجمالي</th>
                          <th className="py-2 pr-4 font-semibold">الدفعة</th>
                          <th className="py-2 pr-4 font-semibold">الانتهاء</th>
                          <th className="py-2 font-semibold">الكمية</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stock.map((product) => (
                          <Fragment key={product.product_id}>
                            <tr className="border-b border-gray-100 dark:border-gray-800">
                              <td className="py-2 pr-4 font-bold text-gray-900 dark:text-white" colSpan={5}>
                                {product.product?.name || `#${product.product_id}`}
                                <span className="ml-2 text-xs text-gray-500 font-normal">({product.total_quantity} وحدة)</span>
                              </td>
                            </tr>
                            {product.batches.map((b) => (
                              <tr key={b.id} className="border-b border-gray-50 dark:border-gray-900 bg-gray-50 dark:bg-gray-900/40">
                                <td className="py-2 pr-4"></td>
                                <td className="py-2 pr-4"></td>
                                <td className="py-2 pr-4 text-gray-600 dark:text-gray-300">{b.batch_number}</td>
                                <td className="py-2 pr-4 text-gray-600 dark:text-gray-300">{b.expiry_date}</td>
                                <td className="py-2 font-semibold text-gray-800 dark:text-gray-200">{b.quantity}</td>
                              </tr>
                            ))}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && tab === 'movements' && (
        <div className="card card-pad overflow-hidden">
          {movements.length === 0 ? (
            <div className="text-center py-12 text-gray-500 dark:text-gray-400 font-semibold">لا توجد حركات مخزون بعد</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-right text-gray-500 dark:text-gray-400">
                    <th className="py-2 pr-4 font-semibold">النوع</th>
                    <th className="py-2 pr-4 font-semibold">المنتج</th>
                    <th className="py-2 pr-4 font-semibold">من ← إلى</th>
                    <th className="py-2 pr-4 font-semibold">الكمية</th>
                    <th className="py-2 font-semibold">التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="py-2 pr-4">
                        <span className={`badge ${(m.type === 'in' || m.type === 'transfer_in') ? 'badge-success' : 'badge-neutral'}`}>
                          {{ in: 'دخول', out: 'خروج', transfer_in: 'تحويل وارد', transfer_out: 'تحويل صادر', receive: 'استلام' }[m.type] || m.type}
                        </span>
                      </td>
                      <td className="py-2 pr-4 font-semibold text-gray-800 dark:text-gray-200">{m.product?.name || productName(m.product_id)}</td>
                      <td className="py-2 pr-4 text-gray-600 dark:text-gray-300">
                        {m.from_warehouse_id ? warehouseName(m.from_warehouse_id) : (m.warehouse?.name || '—')}
                        {m.to_warehouse_id ? ` → ${warehouseName(m.to_warehouse_id)}` : ''}
                      </td>
                      <td className="py-2 pr-4 font-bold text-gray-900 dark:text-white">{m.quantity}</td>
                      <td className="py-2 text-gray-500">{new Date(m.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showAddModal && (
        <Modal title="مخزن جديد" onClose={() => setShowAddModal(false)}>
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <Field label="اسم المخزن"><input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="input" placeholder="المخزن الرئيسي" /></Field>
            <Field label="الموقع"><input type="text" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className="input" placeholder="المدينة / العنوان" /></Field>
            <Field label="الوصف"><input type="text" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className="input" /></Field>
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={formData.is_active} onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} className="w-4 h-4" /> نشط
            </label>
            <ModalActions><button type="submit" className="flex-1 btn-success btn-lg">إنشاء المخزن</button></ModalActions>
          </form>
        </Modal>
      )}

      {showEditModal && (
        <Modal title="تعديل المخزن" onClose={() => setShowEditModal(null)}>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <Field label="اسم المخزن"><input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="input" /></Field>
            <Field label="الموقع"><input type="text" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className="input" /></Field>
            <Field label="الوصف"><input type="text" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className="input" /></Field>
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={formData.is_active} onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} className="w-4 h-4" /> نشط
            </label>
            <ModalActions><button type="submit" className="flex-1 btn-success btn-lg">حفظ التغييرات</button></ModalActions>
          </form>
        </Modal>
      )}

      {receiveModal && activeWarehouse && (
        <Modal title={`استلام مخزون — ${activeWarehouse.name}`} onClose={() => setReceiveModal(false)}>
          <form onSubmit={handleReceive} className="space-y-4">
            <Field label="المنتج">
              <select value={receiveForm.product_id} onChange={(e) => setReceiveForm({ ...receiveForm, product_id: e.target.value })} className="input" required>
                <option value="">اختر منتجًا</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} (المخزون: {p.quantity})</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="رقم الدفعة"><input type="text" required value={receiveForm.batch_number} onChange={(e) => setReceiveForm({ ...receiveForm, batch_number: e.target.value })} className="input" placeholder="BATCH-001" /></Field>
              <Field label="الكمية"><input type="number" min="1" required value={receiveForm.quantity} onChange={(e) => setReceiveForm({ ...receiveForm, quantity: e.target.value })} className="input" /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="تاريخ الانتهاء"><input type="date" required value={receiveForm.expiry_date} onChange={(e) => setReceiveForm({ ...receiveForm, expiry_date: e.target.value })} className="input" /></Field>
              <Field label="الباركود"><input type="text" value={receiveForm.barcode} onChange={(e) => setReceiveForm({ ...receiveForm, barcode: e.target.value })} className="input" /></Field>
            </div>
            <Field label="ملاحظة"><input type="text" value={receiveForm.note} onChange={(e) => setReceiveForm({ ...receiveForm, note: e.target.value })} className="input" /></Field>
            <ModalActions><button type="submit" className="flex-1 btn-success btn-lg">استلام</button></ModalActions>
          </form>
        </Modal>
      )}

      {transferModal && activeWarehouse && (
        <Modal title={`تحويل من — ${activeWarehouse.name}`} onClose={() => setTransferModal(false)}>
          <form onSubmit={handleTransfer} className="space-y-4">
            <Field label="المنتج">
              <select value={transferForm.product_id} onChange={(e) => setTransferForm({ ...transferForm, product_id: e.target.value })} className="input" required>
                <option value="">اختر منتجًا</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="إلى المخزن">
              <select value={transferForm.to_warehouse_id} onChange={(e) => setTransferForm({ ...transferForm, to_warehouse_id: e.target.value })} className="input" required>
                <option value="">اختر الوجهة</option>
                {warehouses.filter((w) => w.id !== activeWarehouse.id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الكمية"><input type="number" min="1" required value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })} className="input" /></Field>
              <Field label="رقم الدفعة (اختياري)"><input type="text" value={transferForm.batch_number} onChange={(e) => setTransferForm({ ...transferForm, batch_number: e.target.value })} className="input" /></Field>
            </div>
            <Field label="ملاحظة"><input type="text" value={transferForm.note} onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })} className="input" /></Field>
            <ModalActions><button type="submit" className="flex-1 btn-success btn-lg">تحويل</button></ModalActions>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-elevated w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
          <h3 className="text-xl font-black text-gray-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">✕</button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</label>
      {children}
    </div>
  )
}

function ModalActions({ children }) {
  return <div className="flex gap-3 pt-2">{children}</div>
}

export default Warehouses
