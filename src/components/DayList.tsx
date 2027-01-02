'use client'
import { addDays, dayOfMonth, WEEKDAYS, weekday, weekStart, type Moment } from '@/lib/dates'
import { expand, isPast, type CalEvent, type Occurrence } from '@/lib/events'

/** 這一天該寫的時間。跨日行程的中間幾天寫「整天」 */
export function timeLabel({ event: e, start, end }: Occurrence, day: string): string {
  if (!e.start_time) return '全天'
  if (day === start) return e.start_time
  return day === end && e.end_time ? `到 ${e.end_time}` : '整天'
}

export function DayEvents({ occs, day, now, onPick }: { occs: Occurrence[]; day: string; now: Moment; onPick: (o: Occurrence) => void }) {
  return occs.filter((o) => o.start <= day && o.end >= day).map((o) => (
    <button key={`${o.event.id}${o.start}`} className={`item ${o.event.category}${isPast(o, now) ? ' past' : ''}`} onClick={() => onPick(o)}>
      <span className="time">{timeLabel(o, day)}</span>
      <span className="name">{o.event.title}{o.event.note && <small>{o.event.note}</small>}</span>
    </button>
  ))
}

type Props = { events: CalEvent[]; cursor: string; now: Moment; onPick: (o: Occurrence) => void; onAdd: (day: string) => void }
export function WeekView({ events, cursor, now, onPick, onAdd }: Props) {
  const first = weekStart(cursor)
  const occs = expand(events, first, addDays(first, 6))
  return (
    <div className="weeklist">
      {[...WEEKDAYS].map((name, i) => {
        const day = addDays(first, i)
        return (
          <section key={day} className={day === now.date ? 'row today' : 'row'}>
            <button className="date" onClick={() => onAdd(day)} aria-label={`在${Number(day.slice(5, 7))}月${dayOfMonth(day)}日 週${WEEKDAYS[weekday(day)]}新增行程`}>
              <small>週{name}</small><b>{dayOfMonth(day)}</b>
            </button>
            <div className="items"><DayEvents occs={occs} day={day} now={now} onPick={onPick} /></div>
          </section>
        )
      })}
    </div>
  )
}
