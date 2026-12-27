// 讓看過的旅程在沒有網路時也打得開：把網頁本身存在手機裡。
// 行程內容由 src/lib/tripStore.ts 另外存，這裡不碰 Supabase 的請求。
const CACHE = 'shell'
const PAGES = ['/', '/trip', '/settings', '/past']
const PICTURES = ['/cat/body.webp', '/cat/bodyw.webp', '/cat/tail.webp', '/cat/tailw.webp', '/cat/eyes.webp', '/cat/peek.webp', '/cat/peekw.webp', '/world.webp']
// 行程裡的照片在別的網站，另外存。最多留這麼多張，超過就丟最舊的
const PHOTOS = 'photos'
const MOST_PHOTOS = 120
const PAGE_WAIT_MS = 4000

/** 存下這幾個頁面和它們用到的程式與樣式，並清掉舊版的 */
async function saveShell() {
  const cache = await caches.open(CACHE)
  const pages = await Promise.all(PAGES.map((p) => fetch(p, { cache: 'no-cache' })))
  if (pages.some((r) => !r.ok || r.redirected)) return
  const html = await Promise.all(pages.map((r) => r.clone().text()))
  const files = [...new Set(html.join().match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? [])]
  const add = async (f) => (await cache.match(f)) || cache.add(f)
  await Promise.all(files.map(add))
  await Promise.allSettled(PICTURES.map(add)) // 少一張圖不影響使用，下次打開再補
  await Promise.all(PAGES.map((p, i) => cache.put(p, pages[i])))
  const keep = new Set([...PAGES, ...files, ...PICTURES].map((f) => new URL(f, location.origin).href))
  await Promise.all((await cache.keys()).filter((r) => !keep.has(r.url)).map((r) => cache.delete(r)))
}

async function savePhotos(urls) {
  const cache = await caches.open(PHOTOS)
  for (const url of urls.slice(0, MOST_PHOTOS)) {
    if (await cache.match(url)) continue
    await fetch(url, { mode: 'no-cors', referrerPolicy: 'no-referrer' }).then((r) => (r.ok || r.type === 'opaque') && cache.put(url, r)).catch(() => {})
  }
  const old = (await cache.keys()).filter((r) => !urls.includes(r.url))
  await Promise.all(old.slice(0, Math.max(0, old.length + urls.length - MOST_PHOTOS)).map((r) => cache.delete(r)))
}

async function page(request, path) {
  const saved = await caches.match(path)
  const live = fetch(request)
  if (!saved) return live
  const slow = new Promise((r) => setTimeout(r, PAGE_WAIT_MS, saved))
  return Promise.race([live.catch(() => saved), slow])
}

/** 看過的國旗存起來 */
async function flag(request) {
  const cache = await caches.open('flags')
  const saved = await cache.match(request.url)
  if (saved) return saved
  const live = await fetch(request)
  if (live.ok) await cache.put(request.url, live.clone())
  return live
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(saveShell())
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
// 每次打開網頁時更新一次，換新版後離線也是新版
self.addEventListener('message', (e) => {
  if (e.data === 'save') e.waitUntil(saveShell().catch(() => {}))
  if (Array.isArray(e.data?.photos)) e.waitUntil(savePhotos(e.data.photos).catch(() => {}))
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  // 別的網站的圖：有存過的才用存的。地圖不存，也不經過這裡
  if (url.origin !== location.origin) {
    if (e.request.destination === 'image' && !url.hostname.endsWith('openstreetmap.org')) e.respondWith(caches.open(PHOTOS).then((c) => c.match(e.request.url)).then((r) => r ?? fetch(e.request)))
    return
  }
  if (e.request.mode === 'navigate' && PAGES.includes(url.pathname)) e.respondWith(page(e.request, url.pathname))
  else if (url.pathname.startsWith('/flags/')) e.respondWith(flag(e.request))
  else if (url.pathname.startsWith('/_next/static/') || PICTURES.includes(url.pathname)) e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)))
})

// 手機通知。內容由 supabase/functions/push 送來。每次都要顯示，否則 iPhone 會取消訂閱
self.addEventListener('push', (e) => {
  const { title, body, tag, url } = e.data?.json() ?? {}
  e.waitUntil(self.registration.showNotification(title ?? '家庭旅遊', { body, tag, data: { url }, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url ?? '/', location.origin).href
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!open) return self.clients.openWindow(url)
    await open.focus()
    if (open.url !== url) await open.navigate(url).catch(() => self.clients.openWindow(url))
  })())
})
