import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Split heavy third-party libs so the first page load is smaller.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          barcode: ['@ericblade/quagga2'],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: Number(process.env.VITE_PORT) || 5174,
    strictPort: true,
    proxy: {
      // Laravel registers every API route under the "/api" prefix
      // (see backend/bootstrap/app.php -> withRouting(api: ...)).
      // Do NOT strip "/api" here, otherwise every proxied request
      // 404s against the backend.
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
