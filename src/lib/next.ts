import { isRide } from './kinds'
import { clock, type Timed } from './schedule'
import { dayCount, toTime } from './text'
import type { Day } from './types'

/** 旅程當地今天的日期 */
export const localDate = (tz: string, now = new Date()): string => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short' }).format(now)

/** 這支手機今天的日期 */
export const phoneDate = (): string => new Date().toLocaleDateString('sv-SE')

/** 下一站是第一個還沒蓋章的地點；都蓋完了就沒有 */
export const nextStop = (timed: Timed[]): Timed | null => timed.find((t) => t.number !== null && !t.stop.stamped) ?? null

/** 還沒到的日子不能先蓋章；忘了蓋的可以之後補 */
export const canStamp = (day: string, today: string): boolean => day <= today

export const daysUntil = (startDate: string, today: string): number => dayCount(today, startDate) - 1

const placeless = (timed: Timed[]) => timed.every((t) => t.number === null)

/** 整天只有搭車搭飛機、沒有地點時，自己要搭的那一班 */
export const onlyRide = (timed: Timed[], me: string): Timed | undefined =>
  placeless(timed) ? timed.find(({ stop: s }) => isRide(s) && (!s.flight?.who.length || s.flight.who.includes(me))) : undefined

/** 看板上「第幾天」後面的時間。只有航班的日子寫起飛時間，不寫當天預設的出發時間 */
export function boardTime(day: Day, timed: Timed[], me: string): string {
  if (!placeless(timed) || !timed.some((t) => isRide(t.stop))) return ` ${toTime(day.startMin)}出發`
  const ride = onlyRide(timed, me)?.stop
  return ride && ride.fixedMin !== null ? ` ${clock(ride.fixedMin)}${ride.kind === 'flight' ? '起飛' : '出發'}` : ''
}
