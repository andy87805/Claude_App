import type { Timed } from './schedule'
import { durationText } from './text'

const WIDTH = 360
const PER_ROW = 4
const GAP = 84
const ROW = 92
const TOP = 60

export type Road = { width: number; height: number; points: [number, number][]; path: string }

/** 當天路線的示意圖：每排 4 站，一排往右、下一排往左。只表示順序，不是實際位置 */
export function road(count: number): Road {
  const left = (WIDTH - (Math.min(count, PER_ROW) - 1) * GAP) / 2
  const points = Array.from({ length: count }, (_, i): [number, number] => {
    const row = Math.floor(i / PER_ROW)
    const column = row % 2 ? PER_ROW - 1 - (i % PER_ROW) : i % PER_ROW
    return [left + column * GAP, TOP + row * ROW]
  })
  const path = points.map(([x, y], i) => {
    if (i === 0) return `M${x} ${y}`
    const [x0, y0] = points[i - 1]!
    if (y !== y0) {
      const out = x > WIDTH / 2 ? WIDTH - 6 : 6 // 到排尾往外繞一圈
      return `C${out} ${y0} ${out} ${y} ${x} ${y}`
    }
    return `Q${(x + x0) / 2} ${y + (i % 2 ? 18 : -18)} ${x} ${y}`
  }).join('')
  return { width: WIDTH, height: TOP + (Math.ceil(count / PER_ROW) - 1) * ROW + 40, points, path }
}

export function travelText(timed: Timed[]): string {
  const legs = timed.slice(1).map((t) => t.leg?.minutes ?? null)
  if (legs.length === 0) return ''
  const unknown = legs.filter((m) => m === null).length
  return unknown ? `還有 ${unknown} 段沒填時間` : `路上 ${durationText(legs.reduce<number>((sum, m) => sum + m!, 0))}`
}
