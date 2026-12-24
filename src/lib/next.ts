import type { Timed } from './schedule'
import { dayCount } from './text'

/** 旅程當地今天的日期 */
export const localDate = (tz: string, now = new Date()): string => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short' }).format(now)

/** 下一站是第一個還沒蓋章的地點；都蓋完了就沒有 */
export const nextStop = (timed: Timed[]): Timed | null => timed.find((t) => t.number !== null && !t.stop.stamped) ?? null

/** 還沒到的日子不能先蓋章；忘了蓋的可以之後補 */
export const canStamp = (day: string, today: string): boolean => day <= today

export const daysUntil = (startDate: string, today: string): number => dayCount(today, startDate) - 1
