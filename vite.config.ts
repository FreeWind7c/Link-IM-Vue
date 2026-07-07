import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      // HTTP 接口：/api/** 代理到后端 Spring（88）。
      // 后端真实路径就带 /api（如 /api/user/register），故保留前缀、不做 rewrite。
      '/api': {
        target: 'http://127.0.0.1:88',
        changeOrigin: true,
      },
      // WebSocket：/ws 代理到后端 8899（与生产 nginx 一致，前端连相对地址）
      '/ws': {
        target: 'ws://127.0.0.1:8899',
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
