import type { Timed } from './schedule'
import { dayCount } from './text'

/** 旅程當地現在的日期，和當天 0 點起的分鐘數 */
export function localNow(tz: string, now = new Date()): { date: string; min: number } {
  const [date, time] = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(now).split(' ') as [string, string]
  const [h, m] = time.split(':').map(Number) as [number, number]
  return { date, min: h * 60 + m }
}

/** 接下來要去的站：還沒離開的第一站。都走完了就停在最後一站，不是今天就看第一站 */
export function nextStop(timed: Timed[], isToday: boolean, nowMin: number): Timed | null {
  const ahead = isToday ? timed.find((t) => t.leave === null || t.leave > nowMin) : timed[0]
  return ahead ?? timed.at(-1) ?? null
}

export const daysUntil = (startDate: string, today: string): number => dayCount(today, startDate) - 1
