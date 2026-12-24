import { distanceKm, norm, plain } from './geo'
import type { Photo } from './types'

/** sure：有把握是同一個地方，可以自動放上去 */
export type Found = Photo & { name: string; sure: boolean }
/** 從貼上的網址找照片。maps：Google 地圖的網址；none：網頁裡沒有照片 */
export type PageAnswer = { ok: true; photos: Found[] } | { ok: false; why: 'denied' | 'bad' | 'maps' | 'none' | 'failed' }

type Point = { lat: number; lon: number }
type Query = { name: string; at: Point | null; tz: string; hotel: boolean }

const TIMEOUT_MS = 10_000
/** 同名的地方離選好的位置這麼近，才算同一個 */
const SAME_PLACE_KM = 3
const SAME_HOTEL_KM = 0.3
const MOST = 9

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`photo ${res.status}`)
  return res.json()
}

type Page = {
  index: number
  title: string
  varianttitles?: Record<string, string>
  pageimage?: string
  coordinates?: Point[]
  imageinfo?: { thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[]
}

/** https://www.mediawiki.org/wiki/Extension:PageImages 只會給可以自由使用的圖，但是要標作者和授權 */
async function wiki(lang: string, name: string, at: Point | null): Promise<Found[]> {
  const ask = async (params: Record<string, string>) => {
    const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...params })
    return ((await getJson(`https://${lang}.wikipedia.org/w/api.php?${query}`)) as { query?: { pages?: Page[] } }).query?.pages ?? []
  }
  const pages = (await ask({ generator: 'search', gsrsearch: name, gsrlimit: '8', prop: 'pageimages|coordinates|info', inprop: 'varianttitles', piprop: 'name', pilicense: 'free' }))
    .filter((p) => p.pageimage).sort((a, b) => a.index - b.index)
  if (pages.length === 0) return []
  const files = await ask({ titles: pages.map((p) => `File:${p.pageimage}`).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '960', iiextmetadatafilter: 'Artist|LicenseShortName' })
  const key = (file: string) => file.slice(file.indexOf(':') + 1).replaceAll('_', ' ')
  return pages.flatMap((p): Found[] => {
    const info = files.find((f) => key(f.title) === key(`File:${p.pageimage}`))?.imageinfo?.[0]
    if (!info?.thumburl || !info.descriptionurl) return []
    const title = p.varianttitles?.['zh-tw'] ?? p.title
    const spot = p.coordinates?.[0]
    const near = !at || !spot || distanceKm(at, spot) < SAME_PLACE_KM
    const by = [text(info.extmetadata?.Artist?.value ?? '').slice(0, 60), info.extmetadata?.LicenseShortName?.value, '維基共享資源'].filter(Boolean).join('，')
    return [{ name: title, src: info.thumburl, page: info.descriptionurl, by: by.slice(0, 120), sure: near && [title, p.title].some((t) => norm(plain(t)) === norm(name)) }]
  })
}

const text = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim()

type Hotel = [name: string, lat: number, lon: number, pictures: number[]]
const GENERIC = /國際|觀光|渡假|度假|溫泉|大?飯店|大?酒店|旅館|旅店|民宿|hotel/gi
const core = (name: string) => norm(name.replace(GENERIC, '')) || norm(name)

/** 觀光署的旅館民宿資料，見 scripts/tw-hotels.mjs */
async function taiwanHotels(name: string, at: Point | null): Promise<Found[]> {
  const list = (await getJson('/tw-hotels.json')) as Hotel[]
  const mine = core(name)
  const hits = list
    .filter(([n]) => {
      const [short, long] = [mine, core(n)].sort((a, b) => a.length - b.length) as [string, string]
      return short.length > 1 && long.includes(short)
    })
    .map(([n, lat, lon, pictures]) => ({ n, pictures, same: norm(n) === norm(name), km: at ? distanceKm(at, { lat, lon }) : null }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0) || Number(b.same) - Number(a.same))
  const [first] = hits
  const sure = first && (first.km === null ? first.same && hits.filter((h) => h.same).length === 1 : first.km < SAME_HOTEL_KM)
  const all = hits.flatMap(({ n, pictures }, i) => pictures.map((id, turn) => ({
    turn, name: n, src: `https://www.taiwanstay.net.tw/TSA/twpic/${id}.jpg`, page: 'https://www.taiwanstay.net.tw/', by: '交通部觀光署 台灣旅宿網', sure: Boolean(sure) && i === 0 && turn === 0,
  })))
  // 每一間先給第一張，再給第二張。sort 不會打亂原本的先後
  return all.sort((a, b) => a.turn - b.turn).map(({ turn: _, ...f }) => f)
}

/** 找照片，有把握的在前面。一個來源壞了就用其他的 */
export async function findPhotos({ name, at, tz, hotel }: Query): Promise<Found[]> {
  const q = plain(name)
  const jobs = [
    ...(hotel && tz === 'Asia/Taipei' ? [taiwanHotels(q, at)] : []),
    wiki('zh', q, at),
    ...(tz === 'Asia/Tokyo' ? [wiki('ja', q, at)] : []),
  ]
  const done = await Promise.allSettled(jobs)
  if (done.every((d) => d.status === 'rejected')) throw new Error('photo')
  const found = done.flatMap((d) => (d.status === 'fulfilled' ? d.value : []))
  const one = found.filter((f, i) => found.findIndex((o) => o.src === f.src) === i)
  return [...one.filter((f) => f.sure), ...one.filter((f) => !f.sure)].slice(0, MOST)
}
