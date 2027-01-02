import { nowInTaipei } from '@/lib/dates'
import { HOLIDAYS, LISTED, officialHolidays } from '@/lib/holidays'

/** 國定假日。程式裡還沒寫的年份，從整理政府辦公日曆表的公開資料讀，一天更新一次；讀不到就先沒有 */
export async function GET(): Promise<Response> {
  const until = Number(nowInTaipei().date.slice(0, 4)) + 1
  const years = Array.from({ length: Math.max(0, until - LISTED) }, (_, i) => LISTED + 1 + i)
  const more = await Promise.all(years.map((y) =>
    fetch(`https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${y}.json`, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : [])).then(officialHolidays).catch(() => ({}))))
  return Response.json({ data: Object.assign({}, HOLIDAYS, ...more) }, { headers: { 'cache-control': 'private, max-age=86400' } })
}
