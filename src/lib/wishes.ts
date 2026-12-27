import { distanceKm } from './geo'
import { dayStops } from './ops'
import { staysOn } from './stays'
import type { Day, Snapshot, Stop, Wish } from './types'

/** 還沒排的，愛心多的在前，一樣多照加入順序 */
export function wishesLeft({ wishes = [], stops }: Snapshot): Wish[] {
  const placed = new Set(stops.filter((s) => !s.deleted).map((s) => s.id))
  return wishes.filter((w) => !w.stopId || !placed.has(w.stopId)).sort((a, b) => b.likes.length - a.likes.length)
}

/** stay 是當晚的住宿，km 是離它多遠，best 是最近的 */
export type NearDay = { day: Day; index: number; stops: Stop[]; stay: Stop | null; km: number | null; best: boolean }

/** 可以排哪幾天，離住宿近的在前。當晚沒有住宿時看早上退房的那間；過去的日子不列 */
export function nearDays(view: Snapshot, wish: Pick<Wish, 'lat' | 'lon'>, today: string): NearDay[] {
  const km = (s: Stop) => (wish.lat === null || wish.lon === null || s.lat == null || s.lon == null ? null : distanceKm({ lat: wish.lat, lon: wish.lon }, { lat: s.lat, lon: s.lon }))
  const rows = view.days.map((day, index) => {
    const nights = staysOn(view, day.date)
    const tonight = nights.filter((n) => n.night > 0)
    const [near] = (tonight.length ? tonight : nights).map(({ stop }) => ({ stay: stop, km: km(stop) })).sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
    return { day, index, stops: dayStops(view, day.id), stay: near?.stay ?? null, km: near?.km ?? null }
  })
  const ahead = rows.filter((r) => r.day.date >= today)
  const list = ahead.length ? ahead : rows
  const least = Math.min(...list.map((r) => r.km ?? Infinity))
  return list
    .map((r) => ({ ...r, best: r.km !== null && r.km === least }))
    .sort((a, b) => (a.km === b.km ? 0 : (a.km ?? Infinity) - (b.km ?? Infinity)))
}
