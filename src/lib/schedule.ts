import { isMemo, isPlace } from './kinds'
import type { Day, Leg, Stop } from './types'

export type Timed = {
  stop: Stop
  /** 第幾個地點；不是地點就是 null */
  number: number | null
  /** 當天 0 點起的分鐘數；超過 1440 表示過了半夜；不知道時為 null */
  arrive: number | null
  leave: number | null
  /** 比固定時間晚到幾分鐘 */
  lateBy: number
  /** 從哪個地點過來。第一個，或中間搭了航班、交通的，就沒有 */
  from: Stop | null
  /** 從 from 過來的路段 */
  leg: Leg | null
}

const DAY = 1440

/** 從當天出發時間開始，一站一站推算。people 是一共幾個人去。少了路段時間就先不推算，直到有固定時間的站 */
export function schedule(day: Day, stops: Stop[], legs: Leg[], people = 0): Timed[] {
  let leave: number | null = null
  let lastKnown = day.startMin
  let count = 0
  let prev: Stop | null = null
  return stops.map((stop) => {
    // 票券、待辦、備註只是寫在旁邊，不影響時間
    if (isMemo(stop)) return { stop, number: null, arrive: stop.fixedMin, leave: null, lateBy: 0, from: null, leg: null }
    // 只有少數人搭的航班，不影響大家的時間
    if (stop.flight?.who.length && stop.flight.who.length * 2 < people) return { stop, number: null, arrive: stop.fixedMin, leave: stop.fixedMin === null ? null : stop.fixedMin + stop.stayMin, lateBy: 0, from: null, leg: null }
    const number = isPlace(stop) ? ++count : null
    const from: Stop | null = prev && isPlace(prev) && isPlace(stop) ? prev : null
    const leg = (from && legs.find((l) => l.fromStop === from.id && l.toStop === stop.id)) ?? null
    // 航班和交通本身就是路程，前後不用再加
    const road = from ? (leg?.minutes ?? null) : 0
    let arrive = !prev ? day.startMin : leave !== null && road !== null ? leave + road : null
    prev = stop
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
    return { stop, number, arrive, leave, lateBy, from, leg }
  })
}

export function clock(min: number | null): string {
  if (min === null) return '—'
  const days = Math.floor(min / DAY)
  const pad = (n: number) => String(n).padStart(2, '0')
  const time = `${pad(Math.floor((min % DAY) / 60))}:${pad(min % 60)}`
  return days === 0 ? time : days === 1 ? `次日 ${time}` : `第 ${days + 1} 天 ${time}`
}
