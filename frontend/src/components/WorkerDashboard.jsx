import { useEffect, useState } from 'react'
import api from '../axios'

const WorkerDashboard = () => {
  const [tasks, setTasks] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    fetchTasks()
  }, [])

  const fetchTasks = async () => {
    try {
      setError('')
      const response = await api.get('/worker/tasks')
      setTasks(response.data)
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل المهام.')
    }
  }

  const completeTask = async (taskId) => {
    try {
      await api.patch(`/worker/tasks/${taskId}/complete`)
      await fetchTasks()
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر إكمال المهمة.')
    }
  }

  return (
    <div className="space-y-6" dir="rtl">
      <h1 className="text-3xl font-bold text-gray-900">مهامي</h1>
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {tasks.map((task) => (
          <div key={task.id} className={`rounded-2xl shadow-lg p-6 border-2 ${task.status === 'completed' ? 'bg-green-50 border-green-300' : 'bg-white border-gray-200'}`}>
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-xl font-bold text-gray-900">{task.title}</h3>
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${task.status === 'completed' ? 'bg-green-200 text-green-800' : 'bg-yellow-200 text-yellow-800'}`}>
                {task.status === 'completed' ? 'مكتملة' : 'قيد التنفيذ'}
              </span>
            </div>
            {task.description && <p className="text-gray-600 mb-4">{task.description}</p>}
            <p className="text-sm text-gray-500 mb-4">المدير: {task.admin?.name}</p>
            {task.status !== 'completed' && (
              <button onClick={() => completeTask(task.id)} className="w-full bg-gradient-to-r from-yellow-500 to-amber-600 text-gray-900 font-bold py-3 px-6 rounded-xl hover:shadow-lg">
                تحديد كمكتملة
              </button>
            )}
          </div>
        ))}
      </div>

      {tasks.length === 0 && <div className="text-center py-12 text-gray-500"><p className="text-lg">لا توجد مهام.</p></div>}
    </div>
  )
}

export default WorkerDashboard
