import type { Timed } from './schedule'
import { durationText } from './text'

export function travelText(timed: Timed[]): string {
  const legs = timed.filter((t) => t.from).map((t) => t.leg?.minutes ?? null)
  if (legs.length === 0) return ''
  const unknown = legs.filter((m) => m === null).length
  return unknown ? `還有 ${unknown} 段沒填時間` : `路上 ${durationText(legs.reduce<number>((sum, m) => sum + m!, 0))}`
}
