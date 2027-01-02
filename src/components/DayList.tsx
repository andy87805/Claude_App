'use client'
import { useLayoutEffect, useRef } from 'react'
import { addDays, dayOfMonth, WEEKDAYS, weekday, weekStart, type Moment } from '@/lib/dates'
import { expand, isPast, timeRange, type CalEvent, type Occurrence } from '@/lib/events'

/** 這一天該寫的時間：開始，和（寫得下時）結束。跨日行程的中間幾天寫「整天」 */
export function timeLabel({ event: e, start, end }: Occurrence, day: string): [string, string?] {
  if (!e.start_time || day === start) return timeRange(e)
  return [day === end && e.end_time ? `到 ${e.end_time}` : '整天']
}

export function DayEvents({ occs, day, now, onPick }: { occs: Occurrence[]; day: string; now: Moment; onPick: (o: Occurrence) => void }) {
  return occs.filter((o) => o.start <= day && o.end >= day).map((o) => {
    const [from, to] = timeLabel(o, day)
    return (
      <button key={`${o.event.id}${o.start}`} className={`item ${o.event.category}${isPast(o, now) ? ' past' : ''}`} onClick={() => onPick(o)}>
        <span className="time">{from}{to && <small>–{to}</small>}</span>
        <span className="name">{o.event.title}{o.event.note && <small>{o.event.note}</small>}</span>
      </button>
    )
  })
}

type Props = { events: CalEvent[]; holidays: Record<string, string>; cursor: string; now: Moment; onPick: (o: Occurrence) => void; onAdd: (day: string) => void }
export function WeekView({ events, holidays, cursor, now, onPick, onAdd }: Props) {
  const first = weekStart(cursor)
  const occs = expand(events, first, addDays(first, 6))
  const list = useRef<HTMLDivElement>(null)
  // 行程多到要捲動時，一打開就看到今天
  useLayoutEffect(() => {
    const today = list.current!.querySelector<HTMLElement>('.today')
    if (today) list.current!.scrollTop = today.offsetTop
  }, [])
  return (
    <div className="weeklist" ref={list}>
      {[...WEEKDAYS].map((name, i) => {
        const day = addDays(first, i)
        return (
          <section key={day} className={`row${day === now.date ? ' today' : ''}${holidays[day] ? ' off' : ''}`}>
            <button className="date" onClick={() => onAdd(day)} aria-label={`在${Number(day.slice(5, 7))}月${dayOfMonth(day)}日 週${WEEKDAYS[weekday(day)]}新增行程`}>
              <small>週{name}</small><b>{dayOfMonth(day)}</b>{holidays[day] && <em>{holidays[day]}</em>}
            </button>
            <div className="items"><DayEvents occs={occs} day={day} now={now} onPick={onPick} /></div>
          </section>
        )
      })}
    </div>
  )
}
