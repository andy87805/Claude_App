// 讓看過的旅程在沒有網路時也打得開：把網頁本身存在手機裡。
// 行程內容由 src/lib/tripStore.ts 另外存，這裡不碰 Supabase 的請求。
const CACHE = 'shell'
const PAGES = ['/', '/trip']
const PICTURES = ['/cat/body.webp', '/cat/bodyw.webp', '/cat/tail.webp', '/cat/tailw.webp', '/cat/eyes.webp', '/cat/peek.webp', '/cat/peekw.webp']
const PAGE_WAIT_MS = 4000

/** 存下兩個頁面和它們用到的程式與樣式，並清掉舊版的 */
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

async function page(request, path) {
  const saved = await caches.match(path)
  const live = fetch(request)
  if (!saved) return live
  const slow = new Promise((r) => setTimeout(r, PAGE_WAIT_MS, saved))
  return Promise.race([live.catch(() => saved), slow])
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(saveShell())
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
// 每次打開網頁時更新一次，換新版後離線也是新版
self.addEventListener('message', (e) => e.data === 'save' && e.waitUntil(saveShell().catch(() => {})))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate' && PAGES.includes(url.pathname)) e.respondWith(page(e.request, url.pathname))
  else if (url.pathname.startsWith('/_next/static/') || PICTURES.includes(url.pathname)) e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)))
})
