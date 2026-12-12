import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './', // нужно, чтобы Electron открывал dist/index.html по file://
  server: {
    host: '0.0.0.0', // Важно для Docker!
    port: 5173,
    watch: {
      usePolling: true, // Решает проблему с обновлением файлов в Docker на Windows
    },
  },
})