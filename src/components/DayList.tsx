'use client'
import { Fragment, useLayoutEffect, useRef } from 'react'
import { addDays, dayOfMonth, WEEKDAYS, weekday, weekOrder, weekStart, type Moment } from '@/lib/dates'
import { expand, isPast, timeRange, type CalEvent, type Occurrence } from '@/lib/events'
import { NoteLinks } from './NoteLinks'
import { usePaint, usePrefs } from './prefs'

/** 這一天該寫的時間：開始，和（寫得下時）結束。跨日行程的中間幾天寫「整天」 */
export function timeLabel({ event: e, start, end }: Occurrence, day: string): [string, string?] {
  if (!e.start_time || day === start) return timeRange(e)
  return [day === end && e.end_time ? `到 ${e.end_time}` : '整天']
}

/** links 是備註的網址和電話要不要另外列出來點 */
export function DayEvents({ occs, day, now, links, onPick }: { occs: Occurrence[]; day: string; now: Moment; links?: boolean; onPick: (o: Occurrence) => void }) {
  const fill = usePaint()
  return occs.filter((o) => o.start <= day && o.end >= day).map((o) => {
    const [from, to] = timeLabel(o, day)
    return (
      <Fragment key={`${o.event.id}${o.start}`}>
      <button className={`item tone${isPast(o, now) ? ' past' : ''}`} style={fill(o.event.category)} data-id={o.event.id} data-start={o.start} onClick={() => onPick(o)}>
        <span className="time">{from.startsWith('到 ') ? <><small>到 </small><b>{from.slice(2)}</b></> : <b>{from}</b>}{to && <small><span className="hide">–</span>{to}</small>}</span>
        <span className="name">{o.title}{o.event.note && <small>{o.event.note}</small>}</span>
      </button>
      {links && <NoteLinks note={o.event.note} />}
      </Fragment>
    )
  })
}

type Props = { events: CalEvent[]; holidays: Record<string, string>; cursor: string; now: Moment; onPick: (o: Occurrence) => void; onAdd: (day: string) => void }
export function WeekView({ events, holidays, cursor, now, onPick, onAdd }: Props) {
  const from = usePrefs().monday ? 1 : 0
  const first = weekStart(cursor, from)
  const occs = expand(events, first, addDays(first, 6))
  const list = useRef<HTMLDivElement>(null)
  // 行程多到要捲動時，一打開就看到今天
  useLayoutEffect(() => {
    const today = list.current!.querySelector<HTMLElement>('.today')
    if (today) list.current!.scrollTop = today.offsetTop
  }, [])
  return (
    <div className="weeklist" ref={list}>
      {weekOrder(from).map((n, i) => {
        const day = addDays(first, i)
        return (
          <section key={day} data-day={day} className={`row${day === now.date ? ' today' : ''}${holidays[day] ? ' off' : ''}`}>
            <button className="date" onClick={() => onAdd(day)} aria-label={`在${Number(day.slice(5, 7))}月${dayOfMonth(day)}日 週${WEEKDAYS[weekday(day)]}新增行程`}>
              <small>週{WEEKDAYS[n]}</small><b>{dayOfMonth(day)}</b>{holidays[day] && <em>{holidays[day]}</em>}
            </button>
            <div className="items"><DayEvents occs={occs} day={day} now={now} onPick={onPick} /></div>
          </section>
        )
      })}
    </div>
  )
}
