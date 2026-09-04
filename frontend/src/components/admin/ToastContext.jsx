import { createContext, useContext, useState, useCallback } from 'react'

const ToastContext = createContext(null)

let idCounter = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const remove = useCallback((id) => {
    setToasts((t) => t.filter((x) => x.id !== id))
  }, [])

  const push = useCallback((message, type = 'success') => {
    const id = ++idCounter
    setToasts((t) => [...t, { id, message, type }])
    setTimeout(() => remove(id), 4200)
  }, [remove])

  const api = {
    success: (m) => push(m, 'success'),
    error: (m) => push(m, 'error'),
    info: (m) => push(m, 'info'),
  }

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed bottom-4 left-4 z-[999] flex flex-col gap-2 max-w-sm w-full">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg text-sm font-semibold animate-[loginSlideUp_.2s_ease-out] ${
              t.type === 'success'
                ? 'bg-white dark:bg-gray-800 border-success-200 dark:border-success-700 text-gray-900 dark:text-white'
                : t.type === 'error'
                  ? 'bg-white dark:bg-gray-800 border-red-300 dark:border-red-700 text-gray-900 dark:text-white'
                  : 'bg-white dark:bg-gray-800 border-accent-300 dark:border-accent-700 text-gray-900 dark:text-white'
            }`}
          >
            <span
              className={`mt-0.5 h-2 w-2 rounded-full shrink-0 ${
                t.type === 'success' ? 'bg-success-500' : t.type === 'error' ? 'bg-red-500' : 'bg-accent-500'
              }`}
            />
            <span className="flex-1">{t.message}</span>
            <button onClick={() => remove(t.id)} className="text-gray-400 hover:text-gray-700 dark:hover:text-white" aria-label="إغلاق">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
