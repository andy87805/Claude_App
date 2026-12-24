import type { Spot } from './places'
import { COUNTRY } from './weather'

/** where 是地址，用來分辨同名的地方 */
export type Hit = Spot & { where: string; fame: number }

type Row = { name?: string; display_name?: string; lat?: string; lon?: string; importance?: number }

// 規定：每秒最多 1 次、結果要存起來、不能邊打字邊查、要標出處
// https://operations.osmfoundation.org/policies/nominatim/
const SEARCH = 'https://nominatim.openstreetmap.org/search'
const GAP_MS = 1100
const TIMEOUT_MS = 10_000
/** 查不到的，一天內不再查 */
const MISS_MS = 24 * 60 * 60_000
/** 在城市附近找：上下左右大約 50 公里 */
const NEARBY = 0.5
/** 不在附近時，夠有名才相信。例如「台北車站」 */
const FAMOUS = 0.3

export function distanceKm(a: Pick<Spot, 'lat' | 'lon'>, b: Pick<Spot, 'lat' | 'lon'>): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** 又有名又近的排前面：遠 40 公里，抵掉很有名和沒沒無聞的差別 */
export const rank = (hits: Hit[], near: Spot | null): Hit[] => {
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
function ask(params: Record<string, string>): Promise<Hit[]> {
  const job = last.then(async () => {
    const get = () => fetch(`${SEARCH}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'zh-TW,zh', limit: '5', ...params })}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    // 它偶爾會回錯誤，等一下通常就好了
    let res = await get().catch(() => null)
    if (!res?.ok) {
      await sleep(GAP_MS * 2)
      res = await get()
    }
    if (!res.ok) throw new Error(`geo ${res.status}`)
    return parseHits(await res.json())
  })
  last = job.catch(() => {}).then(() => sleep(GAP_MS))
  return job
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 「度小月（午餐）」只查「度小月」 */
const plain = (name: string) => name.replace(/[（(【[].*?[)）】\]]/g, ' ').replace(/\s+/g, ' ').trim() || name

const nearby = (name: string, near: Spot) =>
  ask({ q: plain(name), bounded: '1', viewbox: [near.lon - NEARBY, near.lat + NEARBY, near.lon + NEARBY, near.lat - NEARBY].map((n) => n.toFixed(2)).join() })
const anywhere = (name: string, tz: string) => ask({ q: plain(name), ...(COUNTRY[tz] && { countrycodes: COUNTRY[tz].toLowerCase() }) })

/** 讓人自己挑：附近的在前，再來是全國的 */
export async function searchPlaces(name: string, tz: string, near: Spot | null): Promise<Hit[]> {
  const close = near ? rank(await nearby(name, near), near) : []
  if (close.length >= 3) return close
  const far = await anywhere(name, tz)
  return [...close, ...far.filter((f) => close.every((c) => distanceKm(c, f) > 0.05))].slice(0, 6)
}

const asking = new Map<string, Promise<Spot | null>>()

/** 自動找一個有把握的位置；沒把握就回傳 null，不要標錯。同一個地方正在查時不會再查一次 */
export function findPlace(name: string, tz: string, near: Spot | null): Promise<Spot | null> {
  const key = `place:${tz}:${near ? `${near.lat.toFixed(1)},${near.lon.toFixed(1)}` : ''}:${name}`
  const job = asking.get(key) ?? find(key, name, tz, near).finally(() => asking.delete(key))
  asking.set(key, job)
  return job
}

async function find(key: string, name: string, tz: string, near: Spot | null): Promise<Spot | null> {
  const saved = read(key)
  if (saved && (saved.spot || Date.now() - saved.at < MISS_MS)) return saved.spot
  let hit = near ? rank(await nearby(name, near), near)[0] : undefined
  if (!hit) {
    const far = await anywhere(name, tz)
    const top = rank(far, null)[0]
    // 沒有城市可以比對時，只有一個答案也可以相信
    if (top && (top.fame >= FAMOUS || (!near && far.every((f) => distanceKm(f, top) < 5)))) hit = top
  }
  const spot = hit ? { name: hit.name, lat: hit.lat, lon: hit.lon } : null
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), spot }))
  } catch {
    // 空間不足：下次再查一次就好
  }
  return spot
}

function read(key: string): { at: number; spot: Spot | null } | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
