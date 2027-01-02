'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { addDays, dayOfMonth, gridWeeks, WEEKDAYS, weekday, type Moment } from '@/lib/dates'
import { expand, isPast, layoutWeek, type CalEvent } from '@/lib/events'

const TOP = 30 // 日期數字的高度
const LANE = 20 // 一條行程加間距
const MORE = 15 // 「+2」的高度

export function MonthView({ events, cursor, now, onDay }: { events: CalEvent[]; cursor: string; now: Moment; onDay: (day: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setHeight(e.contentRect.height))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  const weeks = gridWeeks(cursor)
  const lanes = Math.max(1, Math.floor((height / weeks.length - TOP - MORE) / LANE))
  const occs = expand(events, weeks[0], addDays(weeks.at(-1)!, 6))
  return (
    <div className="month">
      <div className="weekdays" aria-hidden="true">{[...WEEKDAYS].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="weeks" ref={box}>
        {height > 0 && weeks.map((week) => {
          const { bars, more } = layoutWeek(occs, week, lanes)
          return (
            <div className="week" key={week}>
              {more.map((n, i) => {
                const day = addDays(week, i)
                const count = occs.filter((o) => o.start <= day && o.end >= day).length
                const outside = day.slice(0, 7) !== cursor.slice(0, 7)
                return (
                  <button key={day} className={`cell${outside ? ' outside' : ''}${day === now.date ? ' today' : ''}`} onClick={() => onDay(day)}
                    aria-label={`${Number(day.slice(5, 7))}月${dayOfMonth(day)}日 週${WEEKDAYS[weekday(day)]}，${count ? `${count} 個行程` : '沒有行程'}`}>
                    <b>{dayOfMonth(day)}</b>
                    {n > 0 && <small style={{ top: TOP + lanes * LANE }}>+{n}</small>}
                  </button>
                )
              })}
              {bars.map(({ occ, col, span, lane }) => (
                <div key={`${occ.event.id}${occ.start}`} className={`bar ${occ.event.category}${isPast(occ, now) ? ' past' : ''}`} aria-hidden="true"
                  style={{ left: `calc(${(col / 7) * 100}% + 1px)`, width: `calc(${(span / 7) * 100}% - 2px)`, top: TOP + lane * LANE }}>
                  {occ.event.title}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
