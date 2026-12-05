import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './index.css'

/**
 * 用 HashRouter 而不是 BrowserRouter：
 * - 单文件版是直接双击用 file:// 打开的，BrowserRouter 的 history.pushState
 *   在 file:// 下会因跨路径被浏览器拒绝，导致只有首页能开、点导航没反应；
 * - 静态托管（无 SPA 重写规则）时 hash 路由也不需要额外配置。
 * 代价只是地址里多一个 #（例如 index.html#/calendar），对本地工具没有影响。
 */
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
)

// 仅在公网/局域网 HTTP(S) 浏览器环境中注册 PWA Service Worker（跳过 Mind.exe 桌面端）
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol.startsWith('http') &&
  window.location.hostname !== 'mind.local'
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => undefined)
  })
}
