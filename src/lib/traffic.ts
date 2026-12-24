import { localDate } from './next'
import { schedule, type Timed } from './schedule'
import { toTime } from './text'
import type { Day, Leg, Mode, Stop } from './types'

/** 一段開車要多久。minutes 為 null 表示查不到路；at 是用幾點出發算的，null 表示現在 */
export type Drive = { from: string; to: string; minutes: number | null; delay: number; at: string | null }
/** off：還沒設定金鑰 */
export type TrafficAnswer = { ok: true; drives: Drive[] } | { ok: false; why: 'off' | 'denied' | 'failed' }

/** TomTom 沒有這些地方的資料：https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/product-information/market-coverage */
const NOWHERE = ['Asia/Tokyo', 'Asia/Seoul', 'Asia/Shanghai']
export const hasTraffic = (tz: string): boolean => !NOWHERE.includes(tz)

const modeOf = (leg: Leg | null, day: Day): Mode => leg?.mode ?? day.mode

/** 要查的路段：開車，而且兩站都知道位置 */
export function driveLegs(day: Day, timed: Timed[]): { from: Stop; to: Stop }[] {
  return timed.flatMap(({ stop, leg }, i) => {
    const from = timed[i - 1]?.stop
    return from && modeOf(leg, day) === 'drive' && from.lat != null && stop.lat != null ? [{ from, to: stop }] : []
  })
}

/** 當地時間，格式 2027-02-10T09:30:00。min 可以超過 1440（過了半夜） */
export function localTime(date: string, min: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + Math.floor(min / 1440))
  return `${d.toISOString().slice(0, 10)}T${toTime(min % 1440)}:00`
}

function nowThere(tz: string, now: Date): string {
  const time = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, timeStyle: 'medium' }).format(now)
  return `${localDate(tz, now)}T${time}`
}

type Ask = (from: Stop, to: Stop, departAt: string | null) => Promise<{ minutes: number; delay: number } | null>

/** 照順序查：前一段查到的時間，會影響下一段幾點出發。還沒到的時間用預定的出發時間查，已經過了就用現在 */
export async function driveTimes(day: Day, stops: Stop[], legs: Leg[], tz: string, ask: Ask, now = new Date()): Promise<Drive[]> {
  const drives: Drive[] = []
  let known = legs
  for (const { from, to } of driveLegs(day, schedule(day, stops, legs))) {
    const leave = schedule(day, stops, known).find((t) => t.stop.id === from.id)!.leave ?? day.startMin
    const planned = localTime(day.date, leave)
    const later = planned > nowThere(tz, now)
    const got = await ask(from, to, later ? planned : null)
    drives.push({ from: from.id, to: to.id, minutes: got?.minutes ?? null, delay: got?.delay ?? 0, at: later ? planned.slice(11, 16) : null })
    if (got) known = [...known.filter((l) => l.fromStop !== from.id || l.toStop !== to.id), { fromStop: from.id, toStop: to.id, mode: 'drive', minutes: got.minutes }]
  }
  return drives
}
