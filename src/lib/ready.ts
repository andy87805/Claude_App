import { isPlace } from './kinds'
import { dayStops } from './ops'
import { shortDate, staysOn } from './stays'
import type { Snapshot } from './types'

/** items 的 id：place、pay 是那個地點或住宿；sleep、empty 是那一天 */
export type Check = { id: 'place' | 'pay' | 'sleep' | 'empty'; text: string; items: { id: string; label: string }[] }

/** 出發前還缺什麼。沒缺的不列 */
export function readiness(view: Snapshot): Check[] {
  const { days } = view
  const alive = view.stops.filter((s) => !s.deleted && days.some((d) => d.id === s.dayId))
  const at = (dayId: string) => days.findIndex((d) => d.id === dayId)
  const lost = alive.filter((s) => (s.stay || isPlace(s)) && s.lat == null).sort((a, b) => at(a.dayId) - at(b.dayId) || Number(!a.stay) - Number(!b.stay))
  const unpaid = alive.filter((s) => s.stay && !s.stay.paid).sort((a, b) => at(a.dayId) - at(b.dayId))
  const sleep = days.slice(0, -1).filter((d) => !staysOn(view, d.date).some((n) => n.night > 0))
  const empty = days.filter((d) => dayStops(view, d.id).length === 0)
  const stops = (list: typeof alive) => list.map((s) => ({ id: s.id, label: s.name }))
  const dates = (list: typeof days) => list.map((d) => ({ id: d.id, label: shortDate(d.date) }))
  const checks: Check[] = [
    { id: 'place', text: lost.every((s) => s.stay) ? `${lost.length} 間住宿沒有地圖位置` : `${lost.length} 個地方沒有地圖位置`, items: stops(lost) },
    { id: 'pay', text: `${unpaid.length} 間住宿的付款還沒確認`, items: stops(unpaid) },
    { id: 'sleep', text: `${sleep.length} 個晚上還沒有住宿`, items: dates(sleep) },
    { id: 'empty', text: `${empty.length} 天還沒排行程`, items: dates(empty) },
  ]
  return checks.filter((c) => c.items.length > 0)
}
