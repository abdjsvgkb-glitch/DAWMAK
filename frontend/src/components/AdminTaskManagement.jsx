import { useEffect, useState } from 'react'
import api from '../axios'

const AdminTaskManagement = () => {
  const [tasks, setTasks] = useState([])
  const [workers, setWorkers] = useState([])
  const [formData, setFormData] = useState({ worker_id: '', title: '', description: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      setError('')
      const [tasksResponse, usersResponse] = await Promise.all([
        api.get('/admin/tasks'),
        api.get('/admin/users'),
      ])
      setTasks(tasksResponse.data)
      setWorkers(usersResponse.data.filter((user) => user.role === 'worker'))
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل مهام الأدمن. تأكد أنك داخل بحساب مدير.')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      await api.post('/admin/tasks', formData)
      setFormData({ worker_id: '', title: '', description: '' })
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تعيين المهمة.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6" dir="rtl">
      <h1 className="text-3xl font-bold text-gray-900">إدارة المهام</h1>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-lg p-6">
        <h2 className="text-xl font-bold text-gray-800 mb-4">تعيين مهمة جديدة</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">العامل</label>
            <select
              required
              value={formData.worker_id}
              onChange={(e) => setFormData({ ...formData, worker_id: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-accent-500 focus:border-transparent"
            >
              <option value="">اختر عامل</option>
              {workers.map((worker) => (
                <option key={worker.id} value={worker.id}>{worker.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">عنوان المهمة</label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-accent-500 focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">الوصف</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows={4}
              className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-accent-500 focus:border-transparent"
            />
          </div>

          <button
            type="submit"
            disabled={loading || workers.length === 0}
            className="bg-gradient-to-r from-accent-500 to-accent-600 text-white font-bold py-3 px-8 rounded-xl hover:shadow-lg disabled:opacity-50"
          >
            {loading ? 'جاري الحفظ...' : 'تعيين المهمة'}
          </button>
        </form>
      </div>

      <div className="bg-white rounded-2xl shadow-lg p-6">
        <h2 className="text-xl font-bold text-gray-800 mb-4">المهام</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((task) => (
            <div key={task.id} className="border border-gray-200 rounded-xl p-4">
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-bold text-gray-900">{task.title}</h3>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${task.status === 'completed' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                  {task.status === 'completed' ? 'مكتملة' : 'قيد التنفيذ'}
                </span>
              </div>
              {task.description && <p className="text-sm text-gray-600 mb-3">{task.description}</p>}
              <p className="text-sm text-gray-500">العامل: {task.worker?.name || 'غير محدد'}</p>
            </div>
          ))}
          {tasks.length === 0 && (
            <p className="text-gray-500">لا توجد مهام بعد.</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default AdminTaskManagement
