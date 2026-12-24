import type { Day, Leg, Stop } from './types'

export type Timed = {
  stop: Stop
  /** 當天 0 點起的分鐘數；超過 1440 表示過了半夜；不知道時為 null */
  arrive: number | null
  leave: number | null
  /** 比固定時間晚到幾分鐘 */
  lateBy: number
  /** 從上一站過來的路段 */
  leg: Leg | null
}

const DAY = 1440

/** 從當天出發時間開始，一站一站推算。少了路段時間就先不推算，直到有固定時間的站 */
export function schedule(day: Day, stops: Stop[], legs: Leg[]): Timed[] {
  let leave: number | null = null
  let lastKnown = day.startMin
  return stops.map((stop, i) => {
    const prev = stops[i - 1]
    const leg = (prev && legs.find((l) => l.fromStop === prev.id && l.toStop === stop.id)) ?? null
    let arrive = i === 0 ? day.startMin : leave !== null && leg?.minutes != null ? leave + leg.minutes : null
    let lateBy = 0
    if (stop.fixedMin !== null) {
      // 前面已經排到深夜，固定時間卻是清晨 → 指的是隔天
      const known = arrive ?? lastKnown
      const fixed = stop.fixedMin + (known - stop.fixedMin > DAY / 2 ? DAY : 0)
      lateBy = arrive === null ? 0 : Math.max(0, arrive - fixed)
      arrive = Math.max(arrive ?? fixed, fixed)
    }
    leave = arrive === null ? null : arrive + stop.stayMin
    if (leave !== null) lastKnown = leave
    return { stop, arrive, leave, lateBy, leg }
  })
}

export function clock(min: number | null): string {
  if (min === null) return '—'
  const days = Math.floor(min / DAY)
  const pad = (n: number) => String(n).padStart(2, '0')
  const time = `${pad(Math.floor((min % DAY) / 60))}:${pad(min % 60)}`
  return days === 0 ? time : days === 1 ? `次日 ${time}` : `第 ${days + 1} 天 ${time}`
}
