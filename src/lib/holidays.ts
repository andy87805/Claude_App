import { makeDate, nowInTaipei } from '@/lib/dates'

/** 政府行政機關辦公日曆表裡放假的日子。隔年的通常在前一年年中公布，還沒寫進來的年份由 /api/holidays 去讀 */
export const HOLIDAYS: Record<string, string> = {
  '2026-01-01': '元旦', '2026-02-15': '小年夜', '2026-02-16': '除夕', '2026-02-17': '春節', '2026-02-18': '春節', '2026-02-19': '春節', '2026-02-20': '補假',
  '2026-02-27': '補假', '2026-02-28': '二二八', '2026-04-03': '補假', '2026-04-04': '兒童節', '2026-04-05': '清明節', '2026-04-06': '補假', '2026-05-01': '勞動節',
  '2026-06-19': '端午節', '2026-09-25': '中秋節', '2026-09-28': '教師節', '2026-10-09': '補假', '2026-10-10': '國慶日', '2026-10-25': '光復節', '2026-10-26': '補假', '2026-12-25': '行憲日',
  '2027-01-01': '元旦', '2027-02-04': '小年夜', '2027-02-05': '除夕', '2027-02-06': '春節', '2027-02-07': '春節', '2027-02-08': '春節', '2027-02-09': '補假', '2027-02-10': '補假',
  '2027-02-28': '二二八', '2027-03-01': '補假', '2027-04-04': '兒童節', '2027-04-05': '清明節', '2027-04-06': '補假', '2027-04-30': '補假', '2027-05-01': '勞動節',
  '2027-06-09': '端午節', '2027-09-15': '中秋節', '2027-09-28': '教師節', '2027-10-10': '國慶日', '2027-10-11': '補假', '2027-10-25': '光復節', '2027-12-24': '補假', '2027-12-25': '行憲日', '2027-12-31': '補假',
}
export const LISTED = 2027 // 上面寫到哪一年

const SHORT: [RegExp, string][] = [[/開國/, '元旦'], [/除夕/, '除夕'], [/和平/, '二二八'], [/教師/, '教師節'], [/光復/, '光復節'], [/行憲/, '行憲日']]

/** 把公開資料變成「日期：短名稱」。格式不對的略過 */
export function officialHolidays(raw: unknown): Record<string, string> {
  const found: Record<string, string> = {}
  for (const x of Array.isArray(raw) ? raw : []) {
    const m = /^(\d{4})(\d\d)(\d\d)$/.exec(String(x?.date))
    const day = m && makeDate(Number(m[1]), Number(m[2]), Number(m[3]))
    if (day && x.isHoliday === true && typeof x.description === 'string' && x.description) found[day] = SHORT.find(([re]) => re.test(x.description))?.[1] ?? x.description.slice(0, 10)
  }
  return found
}

/** 程式裡的，加上還沒寫進來的年份（從公開資料讀，一天更新一次；讀不到就先沒有）。只在伺服器用 */
export async function allHolidays(): Promise<Record<string, string>> {
  const until = Number(nowInTaipei().date.slice(0, 4)) + 1
  const years = Array.from({ length: Math.max(0, until - LISTED) }, (_, i) => LISTED + 1 + i)
  const more = await Promise.all(years.map((y) =>
    fetch(`https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${y}.json`, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(3000) } as RequestInit)
      .then((r) => (r.ok ? r.json() : [])).then(officialHolidays).catch(() => ({}))))
  return Object.assign({}, HOLIDAYS, ...more)
}
