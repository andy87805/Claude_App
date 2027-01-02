import { addDays, dayOfMonth, diffDays, makeDate, type Moment } from '@/lib/dates'

export const CATEGORIES = { work: '工作', life: '生活', sport: '運動', other: '其他' } as const
export type Category = keyof typeof CATEGORIES
export const REPEATS = { day: '每天', week: '每週', month: '每月', year: '每年' } as const
export type Repeat = keyof typeof REPEATS

export type CalEvent = {
  id: string
  title: string
  start_date: string
  end_date: string
  start_time: string | null
  end_time: string | null
  category: Category
  note: string
  repeat: Repeat | null
  repeat_until: string | null
  /** 重複行程中，被刪掉或單獨改過的那幾次（那次的開始日期） */
  skips: string[]
}
export type Draft = Omit<CalEvent, 'id' | 'skips'>
/** 行程在某一天的一次。重複的行程會有很多次 */
export type Occurrence = { event: CalEvent; start: string; end: string }

/** 給小工具和 Claude 的精簡內容，不含備註 */
export const brief = ({ event: e, start, end }: Occurrence) => ({ title: e.title, start, end, time: e.start_time, until: e.end_time, kind: e.category })

function* starts(e: CalEvent, from: string, to: string): Generator<string> {
  if (!e.repeat) return yield e.start_date
  const last = e.repeat_until && e.repeat_until < to ? e.repeat_until : to
  if (e.repeat === 'day' || e.repeat === 'week') {
    const step = e.repeat === 'day' ? 1 : 7
    const skip = Math.max(0, Math.ceil(diffDays(e.start_date, from) / step))
    for (let d = addDays(e.start_date, skip * step); d <= last; d = addDays(d, step)) yield d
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
      const end = addDays(start, length)
      if (start <= to && end >= from && !event.skips.includes(start)) found.push({ event, start, end })
    }
  }
  const key = (o: Occurrence) => `${o.start} ${o.event.start_time ?? ''}`
  return found.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.event.title.localeCompare(b.event.title)))
}

// 一個換行單位：一個中文字（連同前面的括號、後面的標點），或一個英文單字，或空白
const UNITS = /\p{Ps}*[\u2e80-\u{3ffff}][\p{Po}\p{Pe}]*|[^\u2e80-\u{3ffff}\s]+|\s+/gu
const wide = (c: string) => (c > '\u{1f000}' ? 1.25 : c >= '\u2e80' ? 1 : /[A-Zmw@%&]/.test(c) ? 0.8 : /[fijlrt.,:;'!|()\s]/.test(c) ? 0.38 : 0.6)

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

/** 把一週的行程排成橫條：跨日的先排，放不下的算進每天的 more。want 是每個行程想佔幾行，有空位才給 */
export function layoutWeek(occs: Occurrence[], week: string, maxLanes: number, want: (occ: Occurrence, span: number) => number = () => 1): { bars: Bar[]; more: number[] } {
  const inWeek = occs
    .map((occ) => ({ occ, col: Math.max(0, diffDays(week, occ.start)), last: Math.min(6, diffDays(week, occ.end)) }))
    .filter((x) => x.col <= x.last)
    .map(({ occ, col, last }) => ({ occ, col, span: last - col + 1 }))
  const list = [...inWeek.filter((x) => x.span > 1), ...inWeek.filter((x) => x.span === 1)]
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
  const rows = list.map(() => 1)
  const wanted = list.map((x) => Math.min(maxLanes, want(x.occ, x.span)))
  let best = place(rows)
  // 一次多給一行、輪流給；會擠掉別的行程就不給
  while (rows.some((r, i) => r < wanted[i])) {
    list.forEach((_, i) => {
      if (rows[i] >= wanted[i]) return
      rows[i]++
      const next = place(rows)
      if (best.bars.every((b) => next.bars.some((n) => n.occ === b.occ))) best = next
      else wanted[i] = --rows[i]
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
