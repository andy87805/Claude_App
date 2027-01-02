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

export type Bar = { occ: Occurrence; col: number; span: number; lane: number }

/** 把一週的行程排成橫條：跨日的先排，放不下的算進每天的 more */
export function layoutWeek(occs: Occurrence[], week: string, maxLanes: number): { bars: Bar[]; more: number[] } {
  const used: boolean[][] = Array.from({ length: 7 }, () => [])
  const more = Array<number>(7).fill(0)
  const bars: Bar[] = []
  const inWeek = occs
    .map((occ) => ({ occ, col: Math.max(0, diffDays(week, occ.start)), last: Math.min(6, diffDays(week, occ.end)) }))
    .filter((x) => x.col <= x.last)
  const long = inWeek.filter((x) => x.last > x.col)
  for (const { occ, col, last } of [...long, ...inWeek.filter((x) => x.last === x.col)]) {
    const cols = Array.from({ length: last - col + 1 }, (_, i) => col + i)
    let lane = 0
    while (cols.some((c) => used[c][lane])) lane++
    if (lane >= maxLanes) cols.forEach((c) => more[c]++)
    else {
      cols.forEach((c) => (used[c][lane] = true))
      bars.push({ occ, col, span: cols.length, lane })
    }
  }
  return { bars, more }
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
