import { brief as shorten } from './brief'
import { addDays, addMinutes, dayOfMonth, diffDays, firstOn, makeDate, WEEKDAYS, weekday, weekStart, type Moment } from '@/lib/dates'

export type Repeat = 'day' | 'week' | 'month' | 'year'

export type CalEvent = {
  id: string
  title: string
  start_date: string
  end_date: string
  start_time: string | null
  end_time: string | null
  /** 分類的 id，名稱和顏色在 prefs */
  category: string
  note: string
  repeat: Repeat | null
  /** 每幾週一次。只有每週重複會用到，1 是每週、2 是每兩週 */
  repeat_every: number
  /** 每週的哪幾天，0 是週日。null 就是跟第一天同一個星期幾 */
  repeat_days: number[] | null
  repeat_until: string | null
  /** 開始前幾分鐘提醒，null 是不提醒。全天行程從當天 00:00 算，所以當天早上 9 點是 -540 */
  remind: number | null
  /** 每年的行程要不要算數字：age 是滿幾歲，years 是幾週年。從 since 那年算起 */
  mark: 'age' | 'years' | null
  since: number | null
  /** 重複行程中，被刪掉或單獨改過的那幾次（那次的開始日期） */
  skips: string[]
}
export type Draft = Omit<CalEvent, 'id' | 'skips'>
/** 行程在某一天的一次。重複的行程會有很多次。title 是要顯示的名稱，生日會加上歲數 */
export type Occurrence = { event: CalEvent; start: string; end: string; title: string }

/** 「媽媽生日 滿 60 歲」「結婚紀念日 5 週年」 */
export function titleOn(e: Pick<CalEvent, 'title' | 'mark' | 'since'>, start: string): string {
  const years = e.mark && e.since ? Number(start.slice(0, 4)) - e.since : 0
  return years < 1 ? e.title : e.mark === 'age' ? `${e.title} 滿 ${years} 歲` : `${e.title} ${years} 週年`
}
const occurrence = (event: CalEvent, start: string): Occurrence => ({ event, start, end: addDays(start, diffDays(event.start_date, event.end_date)), title: titleOn(event, start) })

export const REMINDERS: { timed: [number, string][]; allDay: [number, string][] } = {
  timed: [[0, '開始時'], [10, '10 分鐘前'], [30, '30 分鐘前'], [60, '1 小時前'], [120, '2 小時前'], [1440, '1 天前']],
  allDay: [[-540, '當天早上 9 點'], [240, '前一天晚上 8 點']],
}

const weekDays = (e: Pick<Draft, 'repeat_days' | 'start_date'>) => (e.repeat_days?.length ? e.repeat_days : [weekday(e.start_date)])

/** 「每週一、三、五」「每兩週的週三」 */
export function repeatLabel(e: Pick<Draft, 'repeat' | 'repeat_every' | 'repeat_days' | 'start_date'>): string {
  const [, m, d] = e.start_date.split('-').map(Number)
  const names = () => weekDays(e).toSorted((a, b) => (a || 7) - (b || 7)).map((i) => WEEKDAYS[i]).join('、')
  return e.repeat === 'day' ? '每天' : e.repeat === 'month' ? `每月${d}號` : e.repeat === 'year' ? `每年${m}月${d}日` : e.repeat ? `${e.repeat_every === 2 ? '每兩週的週' : '每週'}${names()}` : ''
}

const HOLIDAY = 'holiday'
/** 假日名稱在月曆上佔一行，跟行程一起排版 */
export const isHoliday = (o: Occurrence) => o.event.id === HOLIDAY
export const holidayOccs = (holidays: Record<string, string>, from: string, to: string): Occurrence[] =>
  Object.entries(holidays).filter(([d]) => d >= from && d <= to).map(([d, title]) => ({
    start: d, end: d, title,
    event: { id: HOLIDAY, title, start_date: d, end_date: d, start_time: null, end_time: null, category: 'other', note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: null, mark: null, since: null, skips: [] },
  }))

/** 給小工具和 Claude 的精簡內容，不含備註。名稱太長時多給幾個短的（short），讓小工具挑放得下的 */
export const brief = ({ event: e, start, end, title }: Occurrence, names: Record<string, string[]> = {}) => {
  const short = shorts(title, names[title])
  return { title, start, end, time: e.start_time, until: e.end_time, kind: e.category, ...(short.length ? { short } : {}) }
}

function* starts(e: CalEvent, from: string, to: string): Generator<string> {
  if (!e.repeat) return yield e.start_date
  const last = e.repeat_until && e.repeat_until < to ? e.repeat_until : to
  if (e.repeat === 'day') {
    for (let d = from > e.start_date ? from : e.start_date; d <= last; d = addDays(d, 1)) yield d
    return
  }
  if (e.repeat === 'week') {
    const days = weekDays(e).toSorted()
    const step = 7 * (e.repeat_every ?? 1)
    const first = weekStart(e.start_date)
    for (let w = addDays(first, Math.max(0, Math.floor(diffDays(first, from) / step)) * step); w <= last; w = addDays(w, step)) {
      for (const n of days) {
        const d = addDays(w, n)
        if (d >= e.start_date && d >= from && d <= last) yield d
      }
    }
    return
  }
  const [y, m] = e.start_date.split('-').map(Number)
  const [ly, lm] = last.split('-').map(Number)
  const step = e.repeat === 'month' ? 1 : 12
  for (let n = m - 1; n <= (ly - y) * 12 + lm - 1; n += step) {
    const d = makeDate(y + Math.floor(n / 12), (n % 12) + 1, dayOfMonth(e.start_date))
    if (d && d <= last) yield d
  }
}

/** 列出這段日期（含頭尾）內的每一次，照日期、全天優先、時間排好 */
export function expand(events: CalEvent[], from: string, to: string): Occurrence[] {
  const found: Occurrence[] = []
  for (const event of events) {
    const length = diffDays(event.start_date, event.end_date)
    for (const start of starts(event, addDays(from, -length), to)) {
      const occ = occurrence(event, start)
      if (start <= to && occ.end >= from && !event.skips.includes(start)) found.push(occ)
    }
  }
  const key = (o: Occurrence) => `${o.start} ${o.event.start_time ?? ''}`
  return found.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.event.title.localeCompare(b.event.title)))
}

// 一個換行單位：一個中文字（連同前面的括號、後面的標點），或一個英文單字，或空白
const UNITS = /\p{Ps}*[\u2e80-\u{3ffff}][\p{Po}\p{Pe}]*|[^\u2e80-\u{3ffff}\s]+|\s+/gu
const wide = (c: string) => (c > '\u{1f000}' ? 1.25 : c >= '\u2e80' ? 1 : /[A-Zmw@%&]/.test(c) ? 0.8 : /[fijlrt.,:;'!|()\s]/.test(c) ? 0.38 : 0.6)

/** 一段字大約是幾個中文字寬 */
export const ems = (text: string) => [...text].reduce((sum, c) => sum + wide(c), 0)

const ROOMS = [12, 9, 6, 4, 3] // 小工具一格一行放得下三到四個中文字，跨日或有空位時更多
const known = new Map<string, string[]>() // 重複的行程名稱一樣，不用每次重算

/** 長名稱的幾個短版，由長到短。本來就短的是空的。names 是 AI 取的 */
export function shorts(title: string, names: string[] = []): string[] {
  const key = [title, ...names].join('\n')
  let list = known.get(key)
  if (!list) {
    list = [...new Set(ROOMS.map((room) => shorten(title, (s) => ems(s) <= room, names)))].filter((s) => s !== title)
    if (known.size > 1000) known.clear()
    known.set(key, list)
  }
  return list
}

/** 一段字在這個寬度下要排幾行。字寬是估的，寧可多算 */
export function linesNeeded(text: string, width: number, size: number): number {
  let lines = 1
  let used = 0
  for (const unit of text.match(UNITS) ?? []) {
    const sizes = [...unit].map((c) => wide(c) * size)
    const total = sizes.reduce((a, b) => a + b, 0)
    if (used + total <= width) { used += total; continue }
    if (!unit.trim()) continue // 換行處的空白不佔位置
    if (used) { lines++; used = 0 }
    for (const w of sizes) {
      if (used && used + w > width) { lines++; used = 0 }
      used += w
    }
  }
  return lines
}

export type Bar = { occ: Occurrence; col: number; span: number; lane: number; rows: number }

/** 把一週的行程排成橫條：假日名稱最上面，再來是跨日的，放不下的算進每天的 more。want 是每個行程可以有的高度，從最小的開始，有空位才給大一點的 */
export function layoutWeek(occs: Occurrence[], week: string, maxLanes: number, sizes: (occ: Occurrence, span: number) => number[] = () => [1]): { bars: Bar[]; more: number[] } {
  const inWeek = occs
    .map((occ) => ({ occ, col: Math.max(0, diffDays(week, occ.start)), last: Math.min(6, diffDays(week, occ.end)) }))
    .filter((x) => x.col <= x.last)
    .map(({ occ, col, last }) => ({ occ, col, span: last - col + 1 }))
  const rank = (x: (typeof inWeek)[number]) => (x.occ.event.id === HOLIDAY ? 0 : x.span > 1 ? 1 : 2)
  const list = inWeek.toSorted((a, b) => rank(a) - rank(b))
  const place = (rows: number[]) => {
    const used: boolean[][] = Array.from({ length: 7 }, () => [])
    const more = Array<number>(7).fill(0)
    const bars: Bar[] = []
    list.forEach((x, i) => {
      const cols = Array.from({ length: x.span }, (_, c) => x.col + c)
      const taken = (lane: number) => cols.some((c) => used[c].slice(lane, lane + rows[i]).some(Boolean))
      let lane = 0
      while (taken(lane)) lane++
      if (lane + rows[i] > maxLanes) return cols.forEach((c) => more[c]++)
      cols.forEach((c) => { for (let r = 0; r < rows[i]; r++) used[c][lane + r] = true })
      bars.push({ ...x, lane, rows: rows[i] })
    })
    return { bars, more }
  }
  const wanted = list.map((x) => sizes(x.occ, x.span).filter((size, i) => !i || size <= maxLanes))
  const rows = wanted.map((w) => w.shift()!)
  let best = place(rows)
  // 一次多給一級、輪流給；會擠掉別的行程就不給
  while (wanted.some((w) => w.length)) {
    list.forEach((_, i) => {
      if (!wanted[i].length) return
      const was = rows[i]
      rows[i] = wanted[i].shift()!
      const next = place(rows)
      if (best.bars.every((b) => next.bars.some((n) => n.occ === b.occ))) best = next
      else { rows[i] = was; wanted[i] = [] }
    })
  }
  return best
}

const plusHour = (t: string) => `${String(Number(t.slice(0, 2)) + 1).padStart(2, '0')}${t.slice(2)}`

/** 這一次什麼時候結束。沒寫結束時間的，當作一小時 */
export function endsAt({ event, end }: Occurrence): string {
  if (!event.start_time) return `${end} 24:00`
  return `${end} ${event.end_time ?? (event.start_date === event.end_date ? plusHour(event.start_time) : '24:00')}`
}
export const isPast = (o: Occurrence, now: Moment) => endsAt(o) <= `${now.date} ${now.time}`

/** 畫面底部顯示的那一個：有時間的優先，沒有才顯示今天的全天行程 */
export function nextUp(events: CalEvent[], now: Moment): { state: 'now' | 'next'; occ: Occurrence } | null {
  const at = `${now.date} ${now.time}`
  const left = expand(events, now.date, addDays(now.date, 60)).filter((o) => !isPast(o, now))
  const pick = left.find((o) => o.event.start_time && o.start <= now.date) ?? left[0]
  return pick ? { state: `${pick.start} ${pick.event.start_time ?? '00:00'}` <= at ? 'now' : 'next', occ: pick } : null
}

/** 修改整個重複系列。on 是正在看的那一次，to 是改好的樣子；算出系列的第一天和跟著移動的 skips */
export function moveSeries(was: CalEvent, on: string, to: Draft): Draft & { skips: string[] } {
  const length = diffDays(to.start_date, to.end_date)
  const at = (start_date: string, skips: string[]) => ({ ...to, start_date, end_date: addDays(start_date, length), skips })
  if (!to.repeat) return at(to.start_date, [])
  // 一週好幾天的，只有正在看的那個星期幾會換日子；其他幾天只跟著換週
  const days = diffDays(on, to.start_date)
  const weeks = diffDays(weekStart(on), weekStart(to.start_date))
  const many = was.repeat === 'week' && weekDays(was).length > 1
  const shift = (d: string) => addDays(d, many && weekday(d) !== weekday(on) ? weeks : days)
  return at(firstOn(shift(was.start_date), to.repeat === 'week' ? to.repeat_days : null), was.skips.map(shift))
}

/** 某個行程在某一天的那一次 */
export const occurrenceOn = (events: CalEvent[], id: string, start: string) => expand(events.filter((e) => e.id === id), start, start).find((o) => o.start === start)

/** 把這一次搬到別天，長度不變。每週重複的，勾選的星期幾跟著換 */
export function moveTo({ event, start, end }: Occurrence, to: string): Draft {
  const { id: _id, skips: _skips, ...e } = event
  return { ...e, start_date: to, end_date: addDays(to, diffDays(start, end)), repeat_days: moveDays(e.repeat_days, start, to) }
}
export const moveDays = (days: number[] | null, from: string, to: string) => days && [...new Set(days.map((n) => (n === weekday(from) ? weekday(to) : n)))].sort()

const startsAt = (o: Occurrence) => `${o.start} ${o.event.start_time}`
/** 時間跟這個行程重疊的其他行程。全天的不算；重複的看三個月內 */
export function clashes(events: CalEvent[], draft: Draft, id?: string): Occurrence[] {
  if (!draft.start_time) return []
  const to = draft.repeat ? addDays(draft.start_date, 92) : draft.end_date
  const mine = expand([{ ...draft, id: '', skips: [] }], draft.start_date, to)
  return expand(events.filter((e) => e.start_time && e.id !== id), draft.start_date, to)
    .filter((o) => mine.some((m) => startsAt(o) < endsAt(m) && startsAt(m) < endsAt(o)))
}

/** 名稱裡有這些字的舊行程，同名的只留最近的一個 */
export function suggest(events: CalEvent[], typed: string, most = 3): CalEvent[] {
  const q = typed.trim().toLowerCase()
  if (!q) return []
  const byTitle = new Map<string, CalEvent>()
  for (const e of events.toSorted((a, b) => (a.start_date < b.start_date ? -1 : 1))) if (e.title.toLowerCase().includes(q)) byTitle.set(e.title, e)
  const rank = (e: CalEvent) => (e.title.toLowerCase().startsWith(q) ? 0 : 1)
  return [...byTitle.values()].reverse().sort((a, b) => rank(a) - rank(b)).slice(0, most)
}

/** 幾點開始、幾點結束。結束在隔天以後的不寫結束 */
export const timeRange = (e: Pick<CalEvent, 'start_date' | 'end_date' | 'start_time' | 'end_time'>): [string, string?] =>
  !e.start_time ? ['全天'] : e.end_time && (e.start_date === e.end_date || (diffDays(e.start_date, e.end_date) === 1 && e.end_time < e.start_time)) ? [e.start_time, e.end_time] : [e.start_time]

/** 從開始到結束多久：「1.5 小時」「3 天」。沒填結束就是空的 */
export function lengthLabel(e: Pick<CalEvent, 'start_date' | 'end_date' | 'start_time' | 'end_time'>): string {
  const days = diffDays(e.start_date, e.end_date)
  if (!e.start_time) return days < 0 ? '' : `${days + 1} 天`
  if (!e.end_time) return ''
  const at = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const m = days * 1440 + at(e.end_time) - at(e.start_time)
  if (m <= 0) return ''
  if (m < 60) return `${m} 分`
  if (m >= 1440) return `${Math.floor(m / 1440)} 天${m % 1440 >= 60 ? ` ${Math.floor((m % 1440) / 60)} 小時` : ''}`
  if (m % 30 === 0) return `${m / 60} 小時`
  return `${Math.floor(m / 60)} 小時 ${m % 60} 分`
}

export type Reminder = { occ: Occurrence; at: string; body: string }
export const LATE = 10 // 排程晚到幾分鐘以內還是要提醒

/** 現在該送出的提醒 */
export function dueReminders(events: CalEvent[], now: Moment): Reminder[] {
  const oldest = addMinutes(now.date, now.time, -LATE)
  return events.filter((e) => e.remind != null).flatMap((e) =>
    expand([e], addDays(now.date, -1), addDays(now.date, Math.max(0, Math.ceil(e.remind! / 1440)) + 1)).flatMap((occ) => {
      const at = addMinutes(occ.start, e.start_time ?? '00:00', -e.remind!)
      if (at <= oldest || at > `${now.date} ${now.time}`) return []
      const day = ['今天', '明天'][diffDays(now.date, occ.start)] ?? `${Number(occ.start.slice(5, 7))}月${dayOfMonth(occ.start)}日 週${WEEKDAYS[weekday(occ.start)]}`
      return [{ occ, at, body: e.start_time ? `${day} ${timeRange(e).join('–')}` : `${day}，全天` }]
    }))
}

const AHEAD = { day: 60, week: 400, month: 400, year: 3000 } // 找下一次時往後看幾天

/** 找名稱或備註裡有這些字的行程。重複的行程只列下一次和上一次 */
export function search(events: CalEvent[], query: string, now: Moment): { ahead: Occurrence[]; before: Occurrence[] } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const ahead: Occurrence[] = []
  const before: Occurrence[] = []
  for (const e of words.length ? events : []) {
    const text = `${e.title}\n${e.note}`.toLowerCase()
    if (!words.every((w) => text.includes(w))) continue
    const all = e.repeat ? expand([e], e.start_date, addDays(e.start_date > now.date ? e.start_date : now.date, AHEAD[e.repeat])) : [occurrence(e, e.start_date)]
    const next = all.find((o) => !isPast(o, now))
    const last = all.findLast((o) => isPast(o, now))
    if (next) ahead.push(next)
    if (last) before.push(last)
  }
  const key = (o: Occurrence) => `${o.start} ${o.event.start_time ?? ''}`
  const order = (a: Occurrence, b: Occurrence) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
  return { ahead: ahead.sort(order), before: before.sort((a, b) => order(b, a)) }
}
