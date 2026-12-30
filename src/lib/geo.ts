import { countryName, WIDE } from './countries'
import { japanese, sameName } from './japanese'
import type { Spot } from './places'
import { COUNTRY, zoneAt } from './weather'
import { countryZone } from './zones'

/** where 是地址，用來分辨同名的地方 */
export type Hit = Spot & { where: string; fame: number }

type Row = { name?: string; display_name?: string; lat?: string; lon?: string; importance?: number; address?: { country_code?: string } }

// 規定：每秒最多 1 次、不能邊打字邊查、要標出處；挑好的位置存進行程，不會每次重查
// https://operations.osmfoundation.org/policies/nominatim/
const SEARCH = 'https://nominatim.openstreetmap.org/search'
const GAP_MS = 1100
const TIMEOUT_MS = 10_000
/** 在城市附近找：上下左右大約 50 公里 */
const NEARBY = 0.5
/** 從 Google 的代碼換算的位置，看過最多差 5 公里 */
const AROUND = 0.07
const AROUND_KM = 8

export function distanceKm(a: Pick<Spot, 'lat' | 'lon'>, b: Pick<Spot, 'lat' | 'lon'>): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** 又有名又近的排前面：遠 40 公里，抵掉很有名和沒沒無聞的差別 */
const rank = (hits: Hit[], near: Spot | null): Hit[] => {
  const score = (h: Hit) => h.fame - (near ? distanceKm(h, near) / 40 : 0)
  return [...hits].sort((a, b) => score(b) - score(a))
}

export function parseHits(data: unknown): Hit[] {
  if (!Array.isArray(data)) return []
  return (data as Row[]).flatMap((r) => {
    const [lat, lon] = [Number(r.lat), Number(r.lon)]
    if (!r.lat || !r.lon || !Number.isFinite(lat) || !Number.isFinite(lon)) return []
    // 地址由小到大，最後是郵遞區號和國家
    const [first = '', ...rest] = (r.display_name ?? '').split(', ')
    const where = rest.slice(0, -1).filter((p) => !/^[\d-]+$/.test(p)).slice(-3).reverse().join('')
    return [{ name: r.name || first, lat, lon, where, fame: r.importance ?? 0 }]
  })
}

let last: Promise<unknown> = Promise.resolve()
/** 排隊，一次只查一個，中間隔一秒 */
function rows(params: Record<string, string>): Promise<unknown> {
  const job = last.then(async () => {
    const get = () => fetch(`${SEARCH}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'zh-TW,zh', limit: '5', ...params })}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    // 它偶爾會回錯誤，等一下通常就好了
    let res = await get().catch(() => null)
    if (!res?.ok) {
      await sleep(GAP_MS * 2)
      res = await get()
    }
    if (!res.ok) throw new Error(`geo ${res.status}`)
    return (await res.json()) as unknown
  })
  last = job.catch(() => {}).then(() => sleep(GAP_MS))
  return job
}
const ask = async (params: Record<string, string>): Promise<Hit[]> => parseHits(await rows(params))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 「度小月（午餐）」只查「度小月」 */
export const plain = (name: string) => name.replace(/[（(【[].*?[)）】\]]/g, ' ').replace(/\s+/g, ' ').trim() || name

const nearby = (name: string, near: Pick<Spot, 'lat' | 'lon'>, half = NEARBY) =>
  ask({ q: plain(name), bounded: '1', viewbox: [near.lon - half, near.lat + half, near.lon + half, near.lat - half].map((n) => n.toFixed(2)).join() })
const anywhere = (name: string, tz: string) => ask({ q: plain(name), ...(COUNTRY[tz] && { countrycodes: COUNTRY[tz].toLowerCase() }) })

/** 比對名稱用：不管大小寫、空格和符號，「X park」等於「Xpark」，「滑雪場」等於「スキー場」，繁體等於簡體 */
export const norm = (text: string) => sameName(text.normalize('NFKC')).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const same = (h: Hit, name: string) => norm(h.name) === norm(plain(name))
/** 其中一個包含另一個，例如「奇美」和「奇美博物館」。一個字不算 */
const alike = (h: Hit, name: string) => {
  const [a, b] = [norm(h.name), norm(plain(name))].sort((x, y) => x.length - y.length) as [string, string]
  return a.length > 1 && b.includes(a)
}
/** 有空格的，連起來再查一次；還是沒有就只查第一段，例如「Xpark 水族館」 */
const spaced = (name: string) => {
  const words = name.split(' ')
  return words.length < 2 ? [name] : [name, words.join(''), ...(words[0]!.length > 1 ? [words[0]!] : [])]
}
/** 在日本就先用日文的寫法查，再用原本的字 */
const spellings = (name: string, tz: string) => {
  const own = plain(name)
  const local = COUNTRY[tz] === 'JP' ? japanese(own) : own
  return local === own ? spaced(own) : [...spaced(local), own]
}

/** 同名的在前，再來是名稱像的；有像的就不列不相干的 */
function tidy(hits: Hit[], name: string, near: Spot | null): Hit[] {
  const some = hits.filter((h) => alike(h, name))
  const list = rank(some.length > 0 ? some : hits, near)
  const one = list.filter((h, i) => list.findIndex((o) => distanceKm(o, h) < 0.05) === i)
  return [...one.filter((h) => same(h, name)), ...one.filter((h) => !same(h, name))].slice(0, 6)
}

/** 讓人自己挑。附近的先給 onPart，再加上全國的 */
export async function searchPlaces(name: string, tz: string, near: Spot | null, onPart?: (hits: Hit[]) => void): Promise<Hit[]> {
  let hits: Hit[] = []
  const found = () => hits.some((h) => alike(h, name))
  const add = (more: Hit[]) => {
    hits = [...hits, ...more]
    if (found()) onPart?.(tidy(hits, name, near))
  }
  for (const q of near ? spellings(name, tz).slice(0, 2) : []) {
    if (!found()) add(await nearby(q, near!))
  }
  if (tidy(hits, name, near).filter((h) => alike(h, name)).length >= 3) return tidy(hits, name, near)
  for (const [i, q] of spellings(name, tz).entries()) {
    if (i === 0 || !found()) add(await anywhere(q, tz))
  }
  return tidy(hits, name, near)
}

/** 已經知道大概在哪裡（最多差幾公里）：只在那附近用名稱找，近的在前 */
export async function searchAround(name: string, tz: string, at: Pick<Spot, 'lat' | 'lon'>): Promise<Hit[]> {
  for (const q of spellings(name, tz).slice(0, 2)) {
    const hits = (await nearby(q, at, AROUND)).filter((h) => distanceKm(h, at) < AROUND_KM).sort((a, b) => distanceKm(a, at) - distanceKm(b, at))
    if (hits.length) return tidy(hits, name, null)
  }
  return []
}

/** 用這裡的字找不到，值得翻成當地的名稱再找。台灣的地方不用翻；有數字的多半是地址 */
export const needsLocal = (hits: Hit[], name: string, tz: string): boolean => tz !== 'Asia/Taipei' && !/\d/.test(name) && !hits.some((h) => alike(h, name))

/** 用翻好的當地名稱找，一個一個試，有就停。by 是用哪個名稱找到的 */
export async function searchLocal(names: string[], tz: string, near: Spot | null): Promise<{ hits: Hit[]; by: string }> {
  for (const by of names) {
    let hits = near ? await nearby(by, near) : []
    if (!hits.length) hits = await anywhere(by, tz)
    if (hits.length) return { hits: tidy(hits, by, near), by }
  }
  return { hits: [], by: '' }
}

/** 全部都在同一個地方，就是它 */
export const onlyPlace = (hits: Hit[]): Hit | undefined => (hits.every((h) => distanceKm(h, hits[0]!) < 1) ? hits[0] : undefined)

/** 名稱一模一樣，而且只有一個地方這樣叫，可以直接幫忙選好 */
export const sureHit = (hits: Hit[], name: string): Hit | undefined => hits.find((h) => same(h, name) && unique(hits, h))

/** 只有一個地方叫這個名字（同一個地方可能有好幾筆） */
export const unique = (hits: Hit[], hit: Hit): boolean => hits.every((h) => norm(h.name) !== norm(hit.name) || distanceKm(h, hit) < 1)

/** 沒內建的城市在哪一國、用哪個時區。太冷門的多半是認錯，當作沒找到 */
export async function findZone(city: string): Promise<{ tz: string; code: string; country: string } | null> {
  const data = await rows({ q: plain(city), featureType: 'settlement', addressdetails: '1' })
  const hit = Array.isArray(data) ? (data as Row[]).find((r) => (r.importance ?? 0) >= 0.4 && r.address?.country_code) : null
  const code = hit?.address?.country_code?.toUpperCase()
  const tz = code && countryZone(code)
  if (!hit || !code || !tz) return null
  const exact = WIDE.includes(code) ? await zoneAt(Number(hit.lat), Number(hit.lon)).catch(() => null) : null
  return { tz: exact ?? tz, code, country: countryName(code) }
}
