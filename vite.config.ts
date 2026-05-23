import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:9080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:9080',
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
