import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The dev server proxies /api to Django so the browser only ever sees one
// origin. That is why there is no django-cors-headers dependency: same-origin
// requests never trigger a preflight.
const apiTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8000'

// Bind mounts on Docker Desktop do not propagate inotify events into the
// container, so file watching has to poll there. Native runs do not.
const usePolling = process.env.VITE_USE_POLLING === 'true'

// Vite answers 403 to any Host it does not recognise, which guards against DNS
// rebinding but also blocks reaching the dev server by its compose service
// name. Named hosts are opted in explicitly rather than disabling the check.
const allowedHosts = process.env.VITE_ALLOWED_HOSTS?.split(',').filter(Boolean) ?? []

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // listen on 0.0.0.0 so the container port mapping reaches it
    allowedHosts,
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
    },
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
  },
})
