import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 同时监听 localhost / 127.0.0.1 / 局域网 IP，避免某些代理或 VPN 只放行其中一种
    host: true,
    // 端口被占用时直接报错，不要静默换到 5174，否则书签地址会打不开
    strictPort: true,
    watch: {
      // 构建产物与截图目录不参与热更新，避免无意义的整页刷新
      ignored: ['**/desktop/app/**', '**/release/**', '**/shots/**', '**/*.log'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
})
