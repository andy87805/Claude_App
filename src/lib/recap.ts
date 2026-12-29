import { isPlace } from './kinds'
import { spent, twd } from './money'
import { dayStops } from './ops'
import { plusDays } from './stays'
import { dayCount } from './text'
import type { Snapshot, Stop } from './types'

export type Recap = {
  /** 有蓋章就只算蓋過章的，都沒蓋就算排了的 */
  places: Pick<Stop, 'id' | 'name' | 'sticker'>[]
  /** 數字和單位，沒有的不列 */
  numbers: [n: number, unit: string][]
  /** 大家花了多少台幣，沒記帳是空的 */
  cost: string
}

/** 旅程回顧要寫的東西。每個人做出來的都一樣 */
export function recapOf(view: Snapshot): Recap {
  const all = view.days.flatMap((d) => dayStops(view, d.id)).filter(isPlace)
  const inked = all.filter((s) => s.stamped)
  const seen = new Set<string>()
  // 同一個地方去兩次只算一個
  const places = (inked.length ? inked : all).filter((s) => !seen.has(s.name) && seen.add(s.name)).map(({ id, name, sticker }) => ({ id, name, sticker }))
  const nights = new Set<string>()
  const flights = new Set<string>()
  for (const s of view.stops) {
    const date = view.days.find((d) => d.id === s.dayId)?.date
    if (s.deleted || !date) continue
    if (s.stay) for (let i = 0; i < s.stay.nights; i++) nights.add(plusDays(date, i))
    // 家人分開搭不同班，同一天同一段只算一趟
    if (s.flight) flights.add(`${date} ${s.flight.from} ${s.flight.to}`)
  }
  const numbers: Recap['numbers'] = [[dayCount(view.trip.startDate, view.trip.endDate), '天'], [places.length, '個地方'], [nights.size, '晚住宿'], [flights.size, '趟飛機']]
  const total = spent(view.costs ?? [])
  return { places, numbers: numbers.filter(([n]) => n > 0), cost: total > 0 ? `${twd(total)} 元` : '' }
}

export const recapText = ({ numbers }: Recap) => numbers.map(([n, unit]) => `${n} ${unit}`).join('、')
