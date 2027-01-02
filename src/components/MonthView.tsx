'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { addDays, dayOfMonth, gridWeeks, WEEKDAYS, weekday, weekOrder, type Moment } from '@/lib/dates'
import { expand, holidayOccs, isHoliday, isPast, layoutWeek, linesNeeded, type CalEvent, type Occurrence } from '@/lib/events'
import { brief } from '@/lib/brief'
import type { Names } from '@/lib/naming'
import { usePaint, usePrefs } from './prefs'

const TOP = 30 // 日期數字的高度
const LINE = 14 // 名稱一行的高度
const TIME = 13 // 名稱下面那行時間的高度
const EDGE = 6 // 色塊上下留白，加上跟下一個的間距
const ONE = LINE + EDGE // 最矮的行程
const MORE = 15 // 「+2」的高度
const MIN = TOP + ONE + MORE + 3 // 一週最少這麼高，放不下整個月就上下捲（手機橫放時）
/** 有寫時間、當天結束的，有空位就把時間寫出來 */
const timed = (o: Occurrence) => !!o.event.start_time && o.start === o.end

type Props = { events: CalEvent[]; names: Names; holidays: Record<string, string>; cursor: string; now: Moment; onDay: (day: string) => void }
export function MonthView({ events, names, holidays, cursor, now, onDay }: Props) {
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
  const lines = (o: Occurrence, span: number, name: string) => linesNeeded(name, (span / 7) * width - 7.5, 12)
  /** 月曆上的名稱最多兩行，太長就縮短；完整的在週檢視和點開以後 */
  const short = (o: Occurrence, span: number, most = 2) => brief(o.title, (name) => lines(o, span, name) <= most, names[o.title])
  /** 有空位就先把名稱寫完，再寫時間 */
  const sizes = (o: Occurrence, span: number) => {
    const all = Array.from({ length: isHoliday(o) ? 1 : lines(o, span, short(o, span)) }, (_, i) => (i + 1) * LINE + EDGE)
    return timed(o) ? [...all, all.at(-1)! + TIME] : all
  }
  const fit = (week: string, height: number) => layoutWeek(occs, week, height, sizes)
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
          const all = fit(week, Math.max(ONE, Math.floor(room)))
          // 全部放得下就用滿整格，否則留一行寫「+2」
          const { bars, more } = all.more.some(Boolean) ? fit(week, Math.max(ONE, Math.floor(room - MORE))) : all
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
                    {n > 0 && <small style={{ top: TOP + Math.max(0, ...bars.filter((b) => b.col <= i && b.col + b.span > i).map((b) => b.lane + b.rows)) }}>+{n}</small>}
                  </button>
                )
              })}
              {bars.map(({ occ, col, span, lane, rows }) => {
                const name = isHoliday(occ) ? occ.title : short(occ, span, Math.floor((rows - EDGE) / LINE) > 1 ? 2 : 1)
                const shown = isHoliday(occ) ? 1 : lines(occ, span, name)
                const time = timed(occ) && rows === sizes(occ, span).at(-1)
                return (
                  <div key={`${occ.event.id}${occ.start}`} className={`bar ${isHoliday(occ) ? 'holiday' : `tone${isPast(occ, now) ? ' past' : ''}`}`} aria-hidden="true" {...(!isHoliday(occ) && { 'data-id': occ.event.id, 'data-start': occ.start })}
                    style={{ ...(!isHoliday(occ) && fill(occ.event.category)), left: `calc(${(col / 7) * 100}% + 1px)`, width: `calc(${(span / 7) * 100}% - 2px)`, top: TOP + lane, height: rows - 2 }}>
                    <span className={shown > 1 ? 'tall' : undefined} style={shown > 1 ? { WebkitLineClamp: shown } : undefined}>{name}</span>
                    {time && <small>{occ.event.start_time}</small>}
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
