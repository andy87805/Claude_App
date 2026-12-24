import Link from 'next/link'
import type { TripSummary } from '@/lib/api'
import { daysUntil } from '@/lib/next'
import { dayCount, rangeText } from '@/lib/text'

export type When = 'now' | 'next' | 'past'
export const whenOf = (t: TripSummary, today: string): When => (t.endDate < today ? 'past' : t.startDate <= today ? 'now' : 'next')

/** 一趟旅程是一張車票，票根寫還有幾天。first 是最近的一趟，比較大張 */
export function TripTicket({ trip, today, first = false }: { trip: TripSummary; today: string; first?: boolean }) {
  const when = whenOf(trip, today)
  const [before, number, after] =
    when === 'now' ? ['第', dayCount(trip.startDate, today), '天'] : when === 'next' ? ['還有', daysUntil(trip.startDate, today), '天'] : ['玩了', dayCount(trip.startDate, trip.endDate), '天']
  return (
    <Link className={first ? 'ticket first' : 'ticket'} data-when={when} href={`/trip?id=${trip.id}`}>
      <span className="ticket-main">
        {first && <small>{when === 'now' ? '正在玩' : '下一趟'}</small>}
        <b>{trip.name}</b>
        <span>{rangeText(trip.startDate, trip.endDate)}</span>
      </span>
      <span className="stub"><small>{before}</small><b>{number}</b><small>{after}</small></span>
    </Link>
  )
}
