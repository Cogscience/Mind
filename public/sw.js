const CACHE_NAME = 'mind-pwa-v3'
const PRECACHE_URLS = [
  './',
  './index.html',
  './favicon.svg',
  './icon-192.png?v=3',
  './icon-512.png?v=3',
  './apple-touch-icon.png?v=3',
  './manifest.webmanifest?v=3',
]

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined)),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

function fetchWithTimeout(req, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
    fetch(req)
      .then((res) => {
        clearTimeout(timer)
        resolve(res)
      })
      .catch((err) => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // 跳过 Supabase 云同步接口和其他跨域请求
  if (url.origin !== self.location.origin) return

  // 静态带 hash 资源（/assets/xxx.js|css）：缓存优先，秒开且不卡网络
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone()
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
          }
          return res
        })
      }),
    )
    return
  }

  // 页面导航与入口文件：2.5 秒网络优先超时自动降级本地缓存，防止弱网/无代理时无限转圈打不开
  event.respondWith(
    fetchWithTimeout(req, 2500)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone()
          void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
        }
        return res
      })
      .catch(() =>
        caches
          .match(req)
          .then((cached) => cached || caches.match('./index.html') || caches.match('./')),
      ),
  )
})
