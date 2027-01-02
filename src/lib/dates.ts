/** 日期一律用 'YYYY-MM-DD' 字串，時間用 'HH:MM'，都是台灣時間 */
export type Moment = { date: string; time: string }

const DAY = 86_400_000
const ms = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`)
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10)

export const WEEKDAYS = '日一二三四五六'
export const addDays = (d: string, n: number) => ymd(ms(d) + n * DAY)
export const diffDays = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY)
export const weekday = (d: string) => new Date(ms(d)).getUTCDay()
/** 這一週的第一天。first 是一週從星期幾開始，0 是週日、1 是週一 */
export const weekStart = (d: string, first = 0) => addDays(d, -((weekday(d) - first + 7) % 7))
/** 從 first 開始排的七個星期幾 */
export const weekOrder = (first: number) => Array.from({ length: 7 }, (_, i) => (i + first) % 7)
export const dayOfMonth = (d: string) => Number(d.slice(8))

/** 從 d 當天算起，第一個落在這幾個星期幾的日子 */
export function firstOn(d: string, days: number[] | null | undefined): string {
  if (!days?.length) return d
  while (!days.includes(weekday(d))) d = addDays(d, 1)
  return d
}

/** 某個時間之後（負的是之前）n 分鐘，格式 'YYYY-MM-DD HH:MM' */
export const addMinutes = (date: string, time: string, n: number) => new Date(Date.parse(`${date}T${time}Z`) + n * 60_000).toISOString().slice(0, 16).replace('T', ' ')

/** 這年這月有這一天才回傳日期 */
export function makeDate(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day))
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day && year >= 1000 && year <= 9999 ? ymd(d.getTime()) : null
}

/** 往前或往後 n 個月的 1 號 */
export function addMonths(d: string, n: number): string {
  const [y, m] = d.split('-').map(Number)
  return ymd(Date.UTC(y, m - 1 + n, 1))
}

/** 該月月曆上每一週的第一天 */
export function gridWeeks(d: string, first = 0): string[] {
  const last = addDays(addMonths(d, 1), -1)
  const weeks: string[] = []
  for (let w = weekStart(addMonths(d, 0), first); w <= last; w = addDays(w, 7)) weeks.push(w)
  return weeks
}

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'short' })
export function nowInTaipei(at = new Date()): Moment {
  const [date, time] = clock.format(at).split(' ')
  return { date, time }
}
