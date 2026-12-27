import { isRide } from './kinds'
import { dayStops } from './ops'
import { type Night, staysOn } from './stays'
import type { Day, Snapshot, Stop } from './types'

export type DayRow = { day: Day; index: number; stops: Stop[] }

/** 住同一間的連續幾天。stays 是空的時，title 說明是什麼日子。move：換住宿那天還沒排怎麼去 */
export type Segment = { key: string; stays: Night[]; title: string; home: boolean; days: DayRow[]; move: boolean }

const names = (g: Segment) => g.stays.map((n) => n.stop.name).sort().join('\n')

/** 整趟照當晚的住宿分段 */
export function segments(view: Snapshot): Segment[] {
  const list: Segment[] = []
  view.days.forEach((day, index) => {
    const stays = staysOn(view, day.date).filter((n) => n.night > 0)
    const home = stays.length === 0 && index === view.days.length - 1
    const key = home ? 'home' : stays.map((n) => n.stop.id).join(' ')
    const stops = dayStops(view, day.id)
    const last = list.at(-1)
    if (last?.key === key) return void last.days.push({ day, index, stops })
    const next: Segment = { key, stays, home, title: home ? (index === 0 ? '當天來回' : '回家') : '還沒有住宿', days: [{ day, index, stops }], move: false }
    next.move = Boolean(last?.stays.length && stays.length) && names(last!) !== names(next) && !stops.some(isRide)
    list.push(next)
  })
  return list
}

/** 看板的第二行 */
export function overviewBoard(view: Snapshot): string {
  const empty = view.days.filter((d) => dayStops(view, d.id).length === 0).length
  return empty ? `還有${empty}天是空的` : '每天都有行程了'
}
