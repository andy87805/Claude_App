'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { addDays, dayOfMonth, gridWeeks, WEEKDAYS, weekday, type Moment } from '@/lib/dates'
import { expand, isPast, layoutWeek, linesNeeded, type CalEvent, type Occurrence } from '@/lib/events'

const TOP = 30 // 日期數字的高度
const LANE = 20 // 一條行程加間距
const MORE = 15 // 「+2」的高度
const LINE = 14 // 名稱排成好幾行時，一行的高度
/** 佔這麼多格的行程寫得下幾行字 */
const linesIn = (rows: number) => (rows === 1 ? 1 : Math.floor((rows * LANE - 4) / LINE))
const rowsFor = (lines: number) => { let rows = 1; while (linesIn(rows) < lines) rows++; return rows }

export function MonthView({ events, cursor, now, onDay }: { events: CalEvent[]; cursor: string; now: Moment; onDay: (day: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize(e.contentRect))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  const weeks = gridWeeks(cursor)
  const room = height / weeks.length - TOP
  const lines = (o: Occurrence, span: number) => linesNeeded(o.event.title, (span / 7) * width - 6, 12)
  const fit = (week: string, lanes: number) => ({ lanes, ...layoutWeek(occs, week, lanes, (o, span) => rowsFor(lines(o, span))) })
  const occs = expand(events, weeks[0], addDays(weeks.at(-1)!, 6))
  return (
    <div className="month">
      <div className="weekdays" aria-hidden="true">{[...WEEKDAYS].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="weeks" ref={box}>
        {height > 0 && weeks.map((week) => {
          const all = fit(week, Math.max(1, Math.floor(room / LANE)))
          // 全部放得下就用滿整格，否則留一行寫「+2」
          const { bars, more, lanes } = all.more.some(Boolean) ? fit(week, Math.max(1, Math.floor((room - MORE) / LANE))) : all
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
              {bars.map(({ occ, col, span, lane, rows }) => {
                const shown = Math.min(linesIn(rows), lines(occ, span))
                return (
                  <div key={`${occ.event.id}${occ.start}`} className={`bar ${occ.event.category}${isPast(occ, now) ? ' past' : ''}`} aria-hidden="true"
                    style={{ left: `calc(${(col / 7) * 100}% + 1px)`, width: `calc(${(span / 7) * 100}% - 2px)`, top: TOP + lane * LANE, height: rows * LANE - 2 }}>
                    <span className={rows > 1 ? 'tall' : undefined} style={rows > 1 ? { lineHeight: `${LINE}px`, WebkitLineClamp: shown } : undefined}>{occ.event.title}</span>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
