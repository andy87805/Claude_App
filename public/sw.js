// 沒有網路時也打得開：把網頁本身存在手機裡。
// 行程內容由 src/lib/client.ts 另外存，這裡不碰 /api 的請求。
const CACHE = 'shell'
const EXTRA = ['/icons/icon-192.png']
const WAIT_MS = 4000

/** 存下首頁和它用到的程式與樣式，並清掉舊版的 */
async function saveShell() {
  const cache = await caches.open(CACHE)
  const page = await fetch('/', { cache: 'no-cache' })
  if (!page.ok || page.redirected) return
  const html = await page.clone().text()
  const files = [...new Set([...(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? []), ...EXTRA])]
  await Promise.all(files.map(async (f) => (await cache.match(f)) || cache.add(f)))
  await cache.put('/', page)
  const keep = new Set(['/', ...files].map((f) => new URL(f, location.origin).href))
  await Promise.all((await cache.keys()).filter((r) => !keep.has(r.url)).map((r) => cache.delete(r)))
}

/** 先用網路上最新的；連不上或太慢就用存著的 */
async function home(request) {
  const saved = await caches.match('/')
  const live = fetch(request)
  if (!saved) return live
  const slow = new Promise((r) => setTimeout(r, WAIT_MS, saved))
  return Promise.race([live.catch(() => saved), slow])
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(saveShell())
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('message', (e) => { if (e.data === 'save') e.waitUntil(saveShell().catch(() => {})) })
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate' && url.pathname === '/') e.respondWith(home(e.request))
  else if (url.pathname.startsWith('/_next/static/') || EXTRA.includes(url.pathname)) e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)))
})

// 行程提醒。iPhone 規定每則推播都要顯示出來
self.addEventListener('push', (e) => {
  const { title, body, day, tag, todo } = e.data.json()
  e.waitUntil(self.registration.showNotification(title, { body, tag, data: { day, todo }, icon: '/icons/icon-192.png' }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { day, todo } = e.notification.data
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async ([open]) => {
    if (!open) return self.clients.openWindow(todo ? '/?todos' : day ? `/?day=${day}` : '/')
    open.postMessage({ day, todo })
    return open.focus()
  }))
})
