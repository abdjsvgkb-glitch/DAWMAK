import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    const loaded = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('/assets/'))
    const cache = await caches.open('dawmak-shell-v1')
    await cache.addAll(['/index.html', ...loaded])
  })
}
