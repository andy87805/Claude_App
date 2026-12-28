import type { Timed } from './schedule'
import { durationText } from './text'

/** 路上一共多久。有的路段沒填就不寫 */
export function travelText(timed: Timed[]): string {
  const legs = timed.filter((t) => t.from).map((t) => t.leg?.minutes ?? null)
  if (legs.length === 0 || legs.includes(null)) return ''
  return `路上 ${durationText(legs.reduce<number>((sum, m) => sum + m!, 0))}`
}
