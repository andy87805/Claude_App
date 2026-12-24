import { dayCount } from './text'
import type { Day, Meals, Snapshot, Stay, Stop } from './types'

export const MEALS: Record<Meals, string> = { none: '不含餐', breakfast: '含早餐', dinner: '含晚餐', both: '含早餐和晚餐' }

export const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)

/** 某一天的住宿。night 是第幾晚，0 表示那天退房 */
export type Night = { stop: Stop; stay: Stay; from: string; to: string; night: number }

/** 只填一次，入住到退房的每一天都查得到。要退房的排前面 */
export function staysOn({ days, stops }: Pick<Snapshot, 'days' | 'stops'>, date: string): Night[] {
  return stops
    .flatMap((stop): Night[] => {
      const from = days.find((d) => d.id === stop.dayId)?.date
      if (stop.deleted || !stop.stay || !from) return []
      const { stay } = stop
      const n = dayCount(from, date)
      if (n < 1 || n > stay.nights + 1) return []
      return [{ stop, stay, from, to: plusDays(from, stay.nights), night: n > stay.nights ? 0 : n }]
    })
    .sort((a, b) => Number(a.night > 0) - Number(b.night > 0) || a.from.localeCompare(b.from) || a.stop.id.localeCompare(b.stop.id))
}

/** 可以選住幾晚：最多到旅程最後一天退房。原本選的一定在裡面 */
export function nightChoices(days: Day[], dayId: string, now: number): number[] {
  const most = Math.max(1, days.length - 1 - days.findIndex((d) => d.id === dayId))
  return [...new Set([...Array.from({ length: most }, (_, i) => i + 1), now])].sort((a, b) => a - b)
}

/** 2027-02-04 → 2/4 */
export const shortDate = (date: string) => date.slice(5).split('-').map(Number).join('/')
export const stayText = (from: string, to: string, nights: number) => `${shortDate(from)} 入住，${shortDate(to)} 退房，住 ${nights} 晚`
