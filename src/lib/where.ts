import type { Spot } from './places'
import { staysOn } from './stays'
import type { Snapshot } from './types'

/** city 填的城市、stay 今晚的住宿、last 昨晚的住宿、before 沿用前一天、none 不知道 */
export type Where = { by: 'city' | 'stay' | 'last' | 'before' | 'none'; key: string; city: string | null; spot: Spot | null }

/** 每一天大概在哪裡，查天氣和附近的地點用 */
export function whereabouts(s: Pick<Snapshot, 'days' | 'stops'>): Where[] {
  let last: Where = { by: 'none', key: '', city: null, spot: null }
  return s.days.map((d): Where => {
    const city = d.city.trim()
    if (city) return (last = { by: 'city', key: `city:${city}`, city, spot: null })
    const beds = staysOn(s, d.date).filter((n) => n.stop.lat != null && n.stop.lon != null)
    const bed = beds.find((n) => n.night > 0) ?? beds[0]
    if (!bed) return last.by === 'none' ? last : { ...last, by: 'before' }
    const { name, lat, lon } = bed.stop
    return (last = { by: bed.night > 0 ? 'stay' : 'last', key: `spot:${lat},${lon}`, city: null, spot: { name, lat: lat!, lon: lon! } })
  })
}
