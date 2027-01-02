'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { addDays, dayOfMonth, gridWeeks, WEEKDAYS, weekday, weekOrder, type Moment } from '@/lib/dates'
import { expand, holidayOccs, isHoliday, isPast, layoutWeek, linesNeeded, type CalEvent, type Occurrence } from '@/lib/events'
import { usePaint, usePrefs } from './prefs'

const TOP = 30 // 日期數字的高度
const LANE = 20 // 一條行程加間距
const MORE = 15 // 「+2」的高度
const MIN = TOP + LANE + MORE + 3 // 一週最少這麼高，放不下整個月就上下捲（手機橫放時）
const LINE = 14 // 名稱排成好幾行時，一行的高度
/** 佔這麼多格的行程寫得下幾行字 */
const linesIn = (rows: number) => (rows === 1 ? 1 : Math.floor((rows * LANE - 4) / LINE))
const rowsFor = (lines: number) => { let rows = 1; while (linesIn(rows) < lines) rows++; return rows }

type Props = { events: CalEvent[]; holidays: Record<string, string>; cursor: string; now: Moment; onDay: (day: string) => void }
export function MonthView({ events, holidays, cursor, now, onDay }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize(e.contentRect))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  const ready = height > 0
  useLayoutEffect(() => {
    const today = box.current!.querySelector('.today:not(.outside)')?.parentElement
    if (today) box.current!.scrollTop = today.offsetTop
  }, [ready])

  const first = usePrefs().monday ? 1 : 0
  const fill = usePaint()
  const weeks = gridWeeks(cursor, first)
  const room = Math.max(MIN, height / weeks.length) - TOP
  const lines = (o: Occurrence, span: number) => linesNeeded(o.title, (span / 7) * width - 6, 12)
  const fit = (week: string, lanes: number) => ({ lanes, ...layoutWeek(occs, week, lanes, (o, span) => rowsFor(lines(o, span))) })
  const last = addDays(weeks.at(-1)!, 6)
  const mine = expand(events, weeks[0], last)
  // 今天已經結束的排到最後，還沒開始的才不會被收進「+2」
  const over = (o: Occurrence) => o.end === now.date && isPast(o, now)
  const occs = [...holidayOccs(holidays, weeks[0], last), ...mine.filter((o) => !over(o)), ...mine.filter(over)]
  return (
    <div className="month">
      <div className="weekdays" aria-hidden="true">{weekOrder(first).map((n) => <span key={n}>{WEEKDAYS[n]}</span>)}</div>
      <div className="weeks" ref={box}>
        {ready && weeks.map((week) => {
          const all = fit(week, Math.max(1, Math.floor(room / LANE)))
          // 全部放得下就用滿整格，否則留一行寫「+2」
          const { bars, more, lanes } = all.more.some(Boolean) ? fit(week, Math.max(1, Math.floor((room - MORE) / LANE))) : all
          return (
            <div className="week" key={week} style={{ minHeight: MIN }}>
              {more.map((n, i) => {
                const day = addDays(week, i)
                const count = mine.filter((o) => o.start <= day && o.end >= day).length
                const outside = day.slice(0, 7) !== cursor.slice(0, 7)
                return (
                  <button key={day} data-day={day} className={`cell${outside ? ' outside' : ''}${day === now.date ? ' today' : ''}${holidays[day] ? ' off' : ''}`} onClick={() => onDay(day)}
                    aria-label={`${Number(day.slice(5, 7))}月${dayOfMonth(day)}日 週${WEEKDAYS[weekday(day)]}，${holidays[day] ? `${holidays[day]}，` : ''}${count ? `${count} 個行程` : '沒有行程'}`}>
                    <b>{dayOfMonth(day)}</b>
                    {n > 0 && <small style={{ top: TOP + lanes * LANE }}>+{n}</small>}
                  </button>
                )
              })}
              {bars.map(({ occ, col, span, lane, rows }) => {
                const shown = Math.min(linesIn(rows), lines(occ, span))
                return (
                  <div key={`${occ.event.id}${occ.start}`} className={`bar ${isHoliday(occ) ? 'holiday' : `tone${isPast(occ, now) ? ' past' : ''}`}`} aria-hidden="true" {...(!isHoliday(occ) && { 'data-id': occ.event.id, 'data-start': occ.start })}
                    style={{ ...(!isHoliday(occ) && fill(occ.event.category)), left: `calc(${(col / 7) * 100}% + 1px)`, width: `calc(${(span / 7) * 100}% - 2px)`, top: TOP + lane * LANE, height: rows * LANE - 2 }}>
                    <span className={rows > 1 ? 'tall' : undefined} style={rows > 1 ? { lineHeight: `${LINE}px`, WebkitLineClamp: shown } : undefined}>{occ.title}</span>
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
