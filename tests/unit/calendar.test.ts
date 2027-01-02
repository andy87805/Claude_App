import { DEFAULT } from '@/lib/prefs'
import { toIcs } from '@/lib/ics'
import { HOLIDAYS, officialHolidays } from '@/lib/holidays'
import { weekday } from '@/lib/dates'
import type { CalEvent } from '@/lib/events'

const ev = (o: Partial<CalEvent>): CalEvent => ({
  id: 'a1', title: '看牙醫', start_date: '2027-01-04', end_date: '2027-01-04', start_time: null, end_time: null,
  category: 'life', note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: null, mark: null, since: null, skips: [], ...o,
})
/** 把折行接回來，方便比對 */
const lines = (...list: CalEvent[]) => toIcs(list, new Date('2027-01-02T03:04:05Z'), DEFAULT.categories).replace(/\r\n /g, '').split('\r\n')

describe('匯出行事曆檔', () => {
  test('有時間的用台灣時間', () => {
    expect(lines(ev({ start_time: '15:00', end_time: '16:30', remind: 30 }))).toEqual(expect.arrayContaining([
      'UID:a1@weekly-schedule', 'DTSTAMP:20270102T030405Z', 'DTSTART;TZID=Asia/Taipei:20270104T150000', 'DTEND;TZID=Asia/Taipei:20270104T163000',
      'SUMMARY:看牙醫', 'CATEGORIES:生活', 'TRIGGER:-PT30M',
    ]))
  })
  test('全天的結束日期要多一天', () => {
    const out = lines(ev({ end_date: '2027-01-05', remind: -540 }))
    expect(out).toEqual(expect.arrayContaining(['DTSTART;VALUE=DATE:20270104', 'DTEND;VALUE=DATE:20270106', 'TRIGGER:PT540M']))
  })
  test('重複、到期日、刪掉的那幾次', () => {
    const out = lines(ev({ start_time: '09:00', repeat: 'week', repeat_every: 2, repeat_days: [1, 3], repeat_until: '2027-03-01', skips: ['2027-01-18'] }))
    expect(out).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=MO,WE;UNTIL=20270301T155959Z')
    expect(out).toContain('EXDATE;TZID=Asia/Taipei:20270118T090000')
    const day = lines(ev({ repeat: 'year', repeat_until: '2030-01-04', skips: ['2028-01-04'] }))
    expect(day).toContain('RRULE:FREQ=YEARLY;UNTIL=20300104')
    expect(day).toContain('EXDATE;VALUE=DATE:20280104')
  })
  test('特殊符號和換行照規定寫', () => {
    expect(lines(ev({ title: 'a,b;c\\d', note: '第一行\n第二行' }))).toEqual(expect.arrayContaining(['SUMMARY:a\\,b\\;c\\\\d', 'DESCRIPTION:第一行\\n第二行']))
  })
  test('每行最多 75 個位元組，不會切壞中文', () => {
    const out = toIcs([ev({ note: '很長的備註'.repeat(40) })], new Date(), DEFAULT.categories)
    for (const l of out.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
    expect(out.replace(/\r\n /g, '')).toContain('很長的備註'.repeat(40))
  })
})

describe('國定假日', () => {
  test('春節、補假、中秋', () => {
    expect(HOLIDAYS['2027-02-05']).toBe('除夕')
    expect(HOLIDAYS['2027-03-01']).toBe('補假')
    expect(HOLIDAYS['2026-09-25']).toBe('中秋節')
    expect(HOLIDAYS['2027-01-04']).toBeUndefined()
  })
  test('週一到週五的假日，前後對得上補假規則', () => {
    // 放假的週六前一天、週日後一天要補假（春節另外順延）
    for (const [d, name] of Object.entries(HOLIDAYS)) if (name === '補假') expect([0, 6]).not.toContain(weekday(d))
  })
  test('之後的年份從公開資料讀，只留假日，名稱縮短', () => {
    const raw = [{ date: '20280101', isHoliday: true, description: '開國紀念日' }, { date: '20280108', isHoliday: true, description: '' }, { date: '20280212', isHoliday: false, description: '補行上班' },
      { date: '20281025', isHoliday: true, description: '臺灣光復暨金門古寧頭大捷紀念日' }, { date: 'x', isHoliday: true, description: '壞資料' }]
    expect(officialHolidays(raw)).toEqual({ '2028-01-01': '元旦', '2028-10-25': '光復節' })
    expect(officialHolidays('壞掉')).toEqual({})
  })
})
