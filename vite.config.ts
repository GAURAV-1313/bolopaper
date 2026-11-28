import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, /api goes to the Node server (npm run server) if it is running.
// Without it the app still works: it falls back to browser speech.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: true, proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } } },
})
