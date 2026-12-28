import { isMemo, isRide } from './kinds'
import { clock, type Timed } from './schedule'
import { dayCount } from './text'
import type { Stop } from './types'

/** 旅程當地今天的日期 */
export const localDate = (tz: string, now = new Date()): string => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short' }).format(now)

/** 這支手機今天的日期 */
export const phoneDate = (): string => new Date().toLocaleDateString('sv-SE')

/** 下一站是第一個還沒蓋章的地點；都蓋完了就沒有 */
export const nextStop = (timed: Timed[]): Timed | null => timed.find((t) => t.number !== null && !t.stop.stamped) ?? null

/** 還沒到的日子不能先蓋章；忘了蓋的可以之後補 */
export const canStamp = (day: string, today: string): boolean => day <= today

export const daysUntil = (startDate: string, today: string): number => dayCount(today, startDate) - 1

const mine = (s: Stop, me: string) => !s.flight?.who.length || s.flight.who.includes(me)
const placeless = (timed: Timed[]) => timed.every((t) => t.number === null)

/** 整天只有搭車搭飛機、沒有地點時，自己要搭的那一班 */
export const onlyRide = (timed: Timed[], me: string): Timed | undefined =>
  placeless(timed) ? timed.find(({ stop: s }) => isRide(s) && mine(s, me)) : undefined

/** 看板上「第幾天」後面的時間：當天自己的第一項有填才寫 */
export function boardTime(timed: Timed[], me: string): string {
  const first = timed.find(({ stop: s }) => !isMemo(s) && mine(s, me))?.stop
  return first && first.fixedMin !== null ? ` ${clock(first.fixedMin)}${first.kind === 'flight' ? '起飛' : isRide(first) ? '出發' : '開始'}` : ''
}
