import { plusDays, shortDate } from './stays'
import { toTime } from './text'
import { guessZone } from './zones'

/** calendar_feed 回傳的內容：一個人在一趟旅程的航班、交通和住宿 */
export type Feed = {
  name: string
  tz: string
  stops: {
    id: string; name: string; kind: 'flight' | 'ride' | 'stay'; date: string; fixedMin: number | null; stayMin: number
    stay: { nights: number; outMin: number | null; alt: string } | null
    flight: { no: string; from: string; to: string } | null
  }[]
}

const TAIWAN = /台灣|臺灣|台北|臺北|桃園|高雄|小港|台中|臺中|清泉崗|台南|臺南|花蓮|台東|臺東|澎湖|馬公|金門|TPE|TSA|KHH|RMQ|TNN|HUN|TTT|MZG|KNH/i
/** 常飛的機場代碼。日本的不用列：不認得時用旅程的時區 */
const CODES: Record<string, string> = {
  NRT: 'Asia/Tokyo', HND: 'Asia/Tokyo', KIX: 'Asia/Tokyo', NGO: 'Asia/Tokyo', CTS: 'Asia/Tokyo', FUK: 'Asia/Tokyo', OKA: 'Asia/Tokyo', ICN: 'Asia/Seoul', GMP: 'Asia/Seoul', PUS: 'Asia/Seoul', CJU: 'Asia/Seoul',
  HKG: 'Asia/Hong_Kong', MFM: 'Asia/Macau', PVG: 'Asia/Shanghai', SHA: 'Asia/Shanghai', PEK: 'Asia/Shanghai', SIN: 'Asia/Singapore', KUL: 'Asia/Kuala_Lumpur', BKK: 'Asia/Bangkok', DMK: 'Asia/Bangkok', CNX: 'Asia/Bangkok', HKT: 'Asia/Bangkok',
  SGN: 'Asia/Ho_Chi_Minh', HAN: 'Asia/Ho_Chi_Minh', DAD: 'Asia/Ho_Chi_Minh', MNL: 'Asia/Manila', CEB: 'Asia/Manila', DPS: 'Asia/Makassar', GUM: 'Pacific/Guam', LAX: 'America/Los_Angeles', SFO: 'America/Los_Angeles', JFK: 'America/New_York',
  LHR: 'Europe/London', CDG: 'Europe/Paris', AMS: 'Europe/Amsterdam', FRA: 'Europe/Berlin', VIE: 'Europe/Vienna', SYD: 'Australia/Sydney', MEL: 'Australia/Melbourne',
}
const PLACES: [RegExp, string][] = [[/仁川|金浦|釜山|濟州/, 'Asia/Seoul'], [/成田|羽田|關西|關空|中部|新千歲|那霸/, 'Asia/Tokyo'], [/樟宜/, 'Asia/Singapore'], [/蘇凡納布|廊曼/, 'Asia/Bangkok'], [/赤鱲角/, 'Asia/Hong_Kong'], [/浦東|虹橋/, 'Asia/Shanghai']]

/** 機場在哪個時區。home：出發那天起飛，或回家那天抵達；這時「松山」是台北松山，不是日本的松山 */
export function zoneOf(airport: string, tz: string, home: boolean): string {
  const name = airport.trim()
  if (TAIWAN.test(name) || (home && name.includes('松山'))) return 'Asia/Taipei'
  if (!name || name.includes('松山')) return tz
  return CODES[/\b[A-Z]{3}\b/.exec(name.toUpperCase())?.[0] ?? ''] ?? PLACES.find(([r]) => r.test(name))?.[1] ?? guessZone(name)?.tz ?? tz
}

/** 當地的日期和幾分，換成標準時間 */
function utc(date: string, min: number, tz: string): Date {
  const wall = Date.parse(date) + min * 60_000
  const shown = (at: number) => Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'medium' }).format(at).replace(' ', 'T')}Z`)
  // 第二次是為了日光節約時間切換的那幾個小時
  const first = wall - (shown(wall) - wall)
  return new Date(wall - (shown(first) - first))
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, '')
const day = (date: string) => date.replaceAll('-', '')
const plain = (text: string) => text.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replace(/\r\n|\r|\n/g, '\\n')

/** 一行最多 75 位元組，超過就折到下一行，不切斷字 */
function fold(line: string): string {
  let [out, size] = ['', 0]
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length
    if (size + bytes > 75) [out, size] = [`${out}\r\n `, 1]
    out += ch
    size += bytes
  }
  return out
}

/** 手機行事曆看得懂的格式（iCalendar） */
export function calendar({ name, tz, stops }: Feed, now = new Date()): string {
  const flights = stops.filter((s) => s.flight)
  const event = (s: Feed['stops'][number]): string[] => {
    const allDay = (to: string) => [`DTSTART;VALUE=DATE:${day(s.date)}`, `DTEND;VALUE=DATE:${day(to)}`]
    const about = (title: string, when: string[], where = '', note = '') =>
      ['BEGIN:VEVENT', `UID:${s.id}@family-trip`, `DTSTAMP:${stamp(now)}`, ...when, `SUMMARY:${plain(title)}`, ...(where ? [`LOCATION:${plain(where)}`] : []), ...(note ? [`DESCRIPTION:${plain(note)}`] : []), 'END:VEVENT']
    if (s.stay) {
      const out = plusDays(s.date, s.stay.nights)
      const note = [s.fixedMin !== null && `${toTime(s.fixedMin)} 起入住`, `${shortDate(out)}${s.stay.outMin === null ? '' : ` ${toTime(s.stay.outMin)} 前`}退房`].filter(Boolean).join('，')
      return about(`住 ${s.name}`, allDay(out), s.stay.alt || s.name, note)
    }
    if (s.fixedMin === null) return s.flight ? about(s.name, allDay(plusDays(s.date, 1)), s.flight.from) : []
    const [from, to] = s.flight ? [zoneOf(s.flight.from, tz, s.date === flights[0]!.date), zoneOf(s.flight.to, tz, s.date === flights.at(-1)!.date)] : [tz, tz]
    const start = utc(s.date, s.fixedMin, from)
    const end = s.stayMin ? utc(s.date, s.fixedMin + s.stayMin, to) : start
    // 沒寫抵達，或時區猜錯算成倒退，就當一小時
    return about(s.name, [`DTSTART:${stamp(start)}`, `DTEND:${stamp(end > start ? end : new Date(start.getTime() + 3600_000))}`], s.flight?.from)
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//family-trip//zh-Hant', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${plain(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H', ...stops.flatMap(event), 'END:VCALENDAR', '']
    .map(fold).join('\r\n')
}
