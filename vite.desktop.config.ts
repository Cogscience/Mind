import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

/**
 * 桌面界面构建：把所有 JS / CSS 内联进一个 HTML，
 * 作为 Mind.exe 的内嵌页面资源。
 *
 *   npm run build:desktop-ui   →  desktop/app/index.html
 */
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
  build: {
    outDir: 'desktop/app',
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    // 单文件必须只产出一个 JS chunk，不能分包
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
})
