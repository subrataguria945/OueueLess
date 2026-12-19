import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const BACKEND_TARGET = 'https://queueless-backend-b2qh.onrender.com'

const apiProxyConfig = {
  '/api-proxy': {
    target: BACKEND_TARGET,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api-proxy/, ''),
    configure: (proxy) => {
      proxy.on('proxyReq', (proxyReq) => {
        proxyReq.removeHeader('origin')
      })
    },
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: apiProxyConfig,
  },
  preview: {
    proxy: apiProxyConfig,
  },
})
