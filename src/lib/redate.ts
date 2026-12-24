import { dayCount } from './text'
import type { Keep, Snapshot, Trip } from './types'

/** 改日期後會被拿掉的一天，以及那天的地點會移到哪一天。規則與資料庫的 edit_trip 相同 */
export type Cut = {
  /** 原本是第幾天（從 0 開始）、哪一天 */
  index: number
  date: string
  /** 地點、住宿和其他行程一共幾個 */
  stops: number
  /** 改好之後是第幾天、哪一天 */
  to: { index: number; date: string }
}

type Range = Pick<Trip, 'startDate' | 'endDate'>

const plus = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
const daysFrom = (a: string, b: string) => dayCount(a, b) - 1

export const overlaps = (old: Range, start: string, end: string): boolean => start <= old.endDate && end >= old.startDate

export function dateProblem(start: string, end: string): string {
  const days = dayCount(start, end)
  if (Number.isNaN(days)) return '請選開始日期和結束日期'
  if (days < 1) return '結束日期不能早於開始日期'
  return days > 30 ? '一趟旅程最多 30 天' : ''
}

export function cutDays(view: Snapshot, start: string, end: string, keep: Keep): Cut[] {
  const shift = keep === 'order' ? daysFrom(view.trip.startDate, start) : 0
  const [first, last] = [plus(view.trip.startDate, shift), plus(view.trip.endDate, shift)]
  const [from, to] = [first > start ? first : start, last < end ? last : end]
  return view.days.flatMap((d, index) => {
    const date = plus(d.date, shift)
    if (date >= from && date <= to) return []
    const near = date < from ? from : to
    return [{ index, date: d.date, stops: view.stops.filter((s) => s.dayId === d.id && !s.deleted).length, to: { index: daysFrom(start, near), date: near } }]
  })
}
