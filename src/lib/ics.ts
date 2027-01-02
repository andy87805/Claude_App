import { addDays } from '@/lib/dates'
import { CATEGORIES, type CalEvent } from '@/lib/events'

const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const FREQ = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }
const plain = (s: string) => s.replace(/[-:]/g, '')
const text = (s: string) => s.replace(/[\\,;]/g, '\\$&').replace(/\r?\n/g, '\\n')
const size = (s: string) => new TextEncoder().encode(s).length

/** 規定每行最多 75 個位元組，太長的折到下一行，開頭空一格 */
function fold(line: string): string {
  const out = ['']
  for (const c of line) {
    if (size(out.at(-1)! + c) > 75) out.push(' ')
    out[out.length - 1] += c
  }
  return out.join('\r\n')
}

function one(e: CalEvent, stamp: string): string[] {
  const at = (name: string, date: string, time: string | null) => (time ? `${name};TZID=Asia/Taipei:${plain(date)}T${plain(time)}00` : `${name};VALUE=DATE:${plain(date)}`)
  const rule = e.repeat && [
    `FREQ=${FREQ[e.repeat]}`, e.repeat_every > 1 && `INTERVAL=${e.repeat_every}`, e.repeat === 'week' && 'WKST=SU',
    e.repeat === 'week' && e.repeat_days?.length && `BYDAY=${e.repeat_days.map((d) => CODES[d]).join(',')}`,
    // 有時間的要寫成世界標準時間：台灣的 23:59:59 是 15:59:59
    e.repeat_until && `UNTIL=${plain(e.repeat_until)}${e.start_time ? 'T155959Z' : ''}`,
  ].filter(Boolean).join(';')
  return [
    'BEGIN:VEVENT', `UID:${e.id}@weekly-schedule`, `DTSTAMP:${stamp}`,
    at('DTSTART', e.start_date, e.start_time),
    ...(!e.start_time ? [at('DTEND', addDays(e.end_date, 1), null)] : e.end_time ? [at('DTEND', e.end_date, e.end_time)] : []),
    ...(rule ? [`RRULE:${rule}`, ...e.skips.map((d) => at('EXDATE', d, e.start_time))] : []),
    `SUMMARY:${text(e.title)}`, `CATEGORIES:${CATEGORIES[e.category]}`, ...(e.note ? [`DESCRIPTION:${text(e.note)}`] : []),
    ...(e.remind == null ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(e.title)}`, `TRIGGER:${e.remind > 0 ? '-' : ''}PT${Math.abs(e.remind)}M`, 'END:VALARM']),
    'END:VEVENT',
  ]
}

/** 所有行程寫成 .ics，iPhone、Google、Outlook 的行事曆都能打開 */
export function toIcs(events: CalEvent[], now: Date): string {
  const stamp = `${plain(now.toISOString()).slice(0, 15)}Z`
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//weekly-schedule//zh-Hant-TW', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:每週行程',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Taipei', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0800', 'TZOFFSETTO:+0800', 'TZNAME:CST', 'END:STANDARD', 'END:VTIMEZONE',
    ...events.flatMap((e) => one(e, stamp)), 'END:VCALENDAR', '',
  ].map(fold).join('\r\n')
}
