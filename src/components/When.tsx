'use client'
import { useState } from 'react'
import { addDays, addMonths, dayOfMonth, diffDays, gridWeeks, WEEKDAYS, weekday, weekOrder } from '@/lib/dates'
import { expand, lengthLabel, type CalEvent, type Draft } from '@/lib/events'
import { categoryOf, type Color } from '@/lib/prefs'
import { Icon, ICONS, Mark, Roll } from './kit'
import { dot, paint, usePrefs } from './prefs'
import { Unfold } from './Unfold'

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const two = (n: number) => String(n).padStart(2, '0')
const hhmm = (m: number) => `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`
/** 不是今年才寫年份 */
export const shortDay = (d: string, today: string) => `${d.slice(0, 4) === today.slice(0, 4) ? `${Number(d.slice(5, 7))}月${dayOfMonth(d)}日` : `${d.slice(0, 4)}/${Number(d.slice(5, 7))}/${dayOfMonth(d)}`} 週${WEEKDAYS[weekday(d)]}`
const fullDay = (d: string) => `${Number(d.slice(0, 4))}年${Number(d.slice(5, 7))}月${dayOfMonth(d)}日 週${WEEKDAYS[weekday(d)]}`

export const Arrow = ({ back }: { back?: boolean }) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>

export type Days = { events: CalEvent[]; holidays: Record<string, string>; today: string }
type CalendarProps = Days & { value: string; onPick: (day: string) => void; min?: string; /** 從哪天到哪天塗上顏色 */ range?: [string, string]; color?: Color; /** 一打開就選月份，選了直接回報那個月的一號 */ onMonth?: (first: string) => void }

/** 選日期的月曆。小圓點是那天已經有的行程；點上面的年月可以直接換月份 */
export function Calendar({ value, onPick, min, range, color = 'gray', events, holidays, today, onMonth }: CalendarProps) {
  const { monday, categories } = usePrefs()
  const first = monday ? 1 : 0
  const [month, setMonth] = useState(() => addMonths(value, 0))
  const [far, setFar] = useState(!!onMonth)
  const [slide, setSlide] = useState('')
  const [was, setWas] = useState(value)
  if (was !== value) { // 在別的地方改了日期，跟著翻到那個月
    setWas(value)
    if (value.slice(0, 7) !== month.slice(0, 7)) setMonth(addMonths(value, 0))
  }
  const turn = (n: number) => { setSlide(n > 0 ? 'from-right' : 'from-left'); setMonth(addMonths(month, n)) }
  const at = diffDays(gridWeeks(month, first)[0], value)
  const last = addDays(addMonths(month, 1), -1)
  const busy = far ? [] : expand(events, month, last)
  const dots = (d: string) => [...new Set(busy.filter((o) => o.start <= d && o.end >= d).map((o) => categoryOf(categories, o.event.category).color))].slice(0, 3)
  const step = far ? 12 : 1
  return (
    <div className="calendar" role="group" aria-label="月曆">
      <div className="cal-top">
        <button type="button" className="cal-title" aria-expanded={far} aria-label={`${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月，換月份`} onClick={() => setFar(!far)}>
          {month.slice(0, 4)}年{!far && `${Number(month.slice(5, 7))}月`}<i aria-hidden="true" />
        </button>
        <button type="button" aria-label={far ? '前一年' : '上個月'} onClick={() => turn(-step)}><Arrow back /></button>
        <button type="button" aria-label={far ? '後一年' : '下個月'} onClick={() => turn(step)}><Arrow /></button>
      </div>
      {far
        ? <div className="cal-months">
            {Array.from({ length: 12 }, (_, i) => {
              const m = `${month.slice(0, 4)}-${two(i + 1)}-01`
              return <button type="button" key={m} aria-pressed={m.slice(0, 7) === value.slice(0, 7)} className={m.slice(0, 7) === today.slice(0, 7) ? 'now' : undefined} onClick={() => { if (onMonth) return onMonth(m); setMonth(m); setFar(false) }}>{i + 1}月</button>
            })}
          </div>
        : <div className={`cal-days ${slide}`} key={month}>
            {weekOrder(first).map((n) => <span key={n} aria-hidden="true">{WEEKDAYS[n]}</span>)}
            {gridWeeks(month, first).flatMap((w) => Array.from({ length: 7 }, (_, i) => addDays(w, i))).map((d) => {
              if (d.slice(0, 7) !== month.slice(0, 7)) return <em key={d} />
              const inside = range && range[0] !== range[1] && d >= range[0] && d <= range[1]
              const look = [inside && 'tone in-range', inside && d === range[0] && 'head', inside && d === range[1] && 'tail', d === today && 'now', holidays[d] && 'off'].filter(Boolean).join(' ')
              return (
                <button type="button" key={d} className={look} style={inside ? paint(color) : undefined} disabled={!!min && d < min} aria-pressed={d === value} aria-label={`${fullDay(d)}${holidays[d] ? `，${holidays[d]}` : ''}`} onClick={() => onPick(d)}>
                  <b>{dayOfMonth(d)}</b>
                  <span className="dots" aria-hidden="true">{dots(d).map((c) => <i key={c} className="tone" style={dot(c)} />)}</span>
                </button>
              )
            })}
            <Mark col={at % 7} row={Math.floor(at / 7)} hide={value.slice(0, 7) !== month.slice(0, 7)} />
          </div>}
    </div>
  )
}

/** 選時間：點一下幾點、點一下幾分。不是 5 的倍數就用 −1、＋1 */
export function Clock({ value, onPick }: { value: string | null; onPick: (time: string) => void }) {
  const h = value === null ? -1 : Number(value.slice(0, 2))
  const m = value === null ? 0 : Number(value.slice(3))
  const nudge = (n: number) => onPick(hhmm((h * 60 + m + n + 1440) % 1440))
  return (
    <div className="clock" role="group" aria-label="時間">
      <div className="sides" aria-hidden="true"><small>上午</small><small>下午</small></div>
      <div className="hours">
        {Array.from({ length: 24 }, (_, n) => <button type="button" key={n} aria-label={`${n} 點`} aria-pressed={n === h} onClick={() => onPick(hhmm(n * 60 + m))}>{n}</button>)}
        <Mark col={h % 6} row={Math.floor(h / 6)} gap={h > 11 ? 10 : 0} hide={h < 0} />
      </div>
      <div className="sides" aria-hidden="true"><small>幾分</small></div>
      <div className="minutes">
        {Array.from({ length: 12 }, (_, i) => i * 5).map((n) => <button type="button" key={n} disabled={h < 0} aria-label={`${n} 分`} aria-pressed={h >= 0 && n === m} onClick={() => onPick(hhmm(h * 60 + n))}>{two(n)}</button>)}
        <Mark col={Math.floor(m / 5) % 6} row={Math.floor(m / 30)} hide={h < 0 || m % 5 !== 0} />
      </div>
      <div className="nudges">
        <button type="button" disabled={h < 0} aria-label="早 1 分鐘" onClick={() => nudge(-1)}>−1 分</button>
        <button type="button" disabled={h < 0} aria-label="晚 1 分鐘" onClick={() => nudge(1)}>＋1 分</button>
      </div>
    </div>
  )
}

const LENGTHS: [number, string][] = [[30, '30 分鐘'], [60, '1 小時'], [90, '1.5 小時'], [120, '2 小時'], [180, '3 小時']]
export type Field = 'start_date' | 'end_date' | 'start_time' | 'end_time'
type Props = Days & {
  v: Draft; open: string | null; onOpen: (f: Field | null) => void; color: Color
  onStart: (day: string) => void; onEnd: (day: string) => void; onFrom: (time: string) => void; onTo: (time: string) => void; onTimed: () => void
  /** 從開始算起多久 */ onLength: (minutes: number) => void
}
/** 開始和結束並排，中間的色條寫多久。點哪一個就在下面展開來選 */
export function When({ v, open, onOpen, color, onStart, onEnd, onFrom, onTo, onTimed, onLength, ...days }: Props) {
  /** 全天的時候日期就是主角，像日曆那樣放大 */
  const leaf = (day: string) => <><small>{day.slice(0, 4) !== days.today.slice(0, 4) && `${day.slice(0, 4)}年`}{Number(day.slice(5, 7))}月 週{WEEKDAYS[weekday(day)]}</small><Roll text={String(dayOfMonth(day))} /></>
  const show = (f: Field, text: string, value: string, empty: boolean) => {
    if (empty) return <><Icon d={ICONS.plus} />{text}</>
    if (f.endsWith('time')) return <Roll text={text} />
    return v.start_time ? text : leaf(value)
  }
  const field = (f: Field, name: string, text: string, value: string, empty = false) => (
    <button type="button" className={`${f.endsWith('time') ? 'at' : 'on'}${empty ? ' empty' : ''}`} value={value} aria-label={`${name}：${text}`} aria-expanded={open === f}
      onClick={() => { if (!v.start_time && f.endsWith('time')) onTimed(); onOpen(open === f ? null : f) }}>{show(f, text, value, empty)}</button>
  )
  const length = lengthLabel(v)
  const spent = v.start_time && v.end_time ? (Date.parse(`${v.end_date}T${v.end_time}Z`) - Date.parse(`${v.start_date}T${v.start_time}Z`)) / 60_000 : 0
  return (
    <>
      <div className={v.start_time ? 'span' : 'span all-day'}>
        <small>開始</small><small>結束</small>
        {field('start_date', '開始日期', shortDay(v.start_date, days.today), v.start_date)}
        {field('end_date', '結束日期', shortDay(v.end_date, days.today), v.end_date)}
        {field('start_time', '開始時間', v.start_time ?? '加時間', v.start_time ?? '', !v.start_time)}
        {v.start_time && field('end_time', '結束時間', v.end_time ?? '加時間', v.end_time ?? '', !v.end_time)}
        <i className="tone" style={paint(color)}><span key={length}>{length}</span></i>
      </div>
      {open === 'start_date' && <Unfold key="a"><Calendar {...days} value={v.start_date} range={[v.start_date, v.end_date]} color={color} onPick={onStart} /></Unfold>}
      {open === 'end_date' && <Unfold key="b"><Calendar {...days} value={v.end_date} min={v.start_date} range={[v.start_date, v.end_date]} color={color} onPick={onEnd} /></Unfold>}
      {open === 'start_time' && v.start_time && <Unfold key="c"><Clock value={v.start_time} onPick={onFrom} /></Unfold>}
      {open === 'end_time' && v.start_time && (
        <Unfold key="d">
          <div className="lengths" role="group" aria-label="多久">
            {LENGTHS.map(([m, name]) => <button type="button" key={m} aria-pressed={spent === m} onClick={() => onLength(m)}>{name}</button>)}
            <button type="button" aria-pressed={!v.end_time} onClick={() => onTo('')}>不填</button>
          </div>
          <Clock value={v.end_time} onPick={onTo} />
        </Unfold>
      )}
    </>
  )
}
export { mins, hhmm }
