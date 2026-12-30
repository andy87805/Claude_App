import { isPlace, isRide } from './kinds'
import type { Mode, Stop } from './types'

// 免金鑰的 Google 地圖連結：https://developers.google.com/maps/documentation/urls/get-started

const TRAVEL: Record<Mode, string> = { drive: 'driving', transit: 'transit', walk: 'walking' }
/** 手機瀏覽器一條路線最多 3 個中途點 */
const MAX_WAYPOINTS = 3

function mapsUrl(path: string, params: Record<string, string | null | undefined>): string {
  const query = Object.entries({ api: '1', ...params })
    .filter((e): e is [string, string] => Boolean(e[1]))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
  return `https://www.google.com/maps/${path}/?${query.join('&')}`
}

/** 自己標過位置的用座標，其他用名稱，Google 才會顯示那家店的資料。飯店用當地名稱比較準 */
const at = (s: Stop): string => (s.pinned && s.lat != null ? `${s.lat},${s.lon}` : s.stay?.alt || s.name)

/** Google 的地點編號。改了名字位置會清掉，編號也跟著不算 */
const placeId = (s: Stop) => (s.pinned ? s.placeId : null)

export function placeUrl(stop: Stop): string {
  return mapsUrl('search', { query: at(stop), query_place_id: placeId(stop) })
}

function routeUrl(stops: Stop[], mode: Mode): string {
  const from = stops[0]!
  const to = stops[stops.length - 1]!
  const via = stops.slice(1, -1)
  return mapsUrl('dir', {
    origin: at(from),
    origin_place_id: placeId(from),
    destination: at(to),
    destination_place_id: placeId(to),
    waypoints: via.map((s) => at(s).replaceAll('|', ' ')).join('|'),
    waypoint_place_ids: via.every(placeId) ? via.map(placeId).join('|') : null,
    travelmode: TRAVEL[mode],
  })
}

export function legUrl(from: Stop, to: Stop, mode: Mode): string {
  return routeUrl([from, to], mode)
}

/** 整天的路線；站太多時分成幾條接續。Google 不支援大眾運輸加中途點，所以只能逐段看 */
export function dayUrls(stops: Stop[], mode: Mode): string[] {
  if (mode === 'transit') return []
  // 中間搭了飛機或車，就從下車的地方重新開始
  const runs: Stop[][] = [[]]
  for (const s of stops) {
    if (isRide(s)) runs.push([])
    else if (isPlace(s)) runs.at(-1)!.push(s)
  }
  return runs.flatMap((run) => {
    const urls: string[] = []
    for (let i = 0; i < run.length - 1; i += MAX_WAYPOINTS + 1) urls.push(routeUrl(run.slice(i, i + MAX_WAYPOINTS + 2), mode))
    return urls
  })
}
