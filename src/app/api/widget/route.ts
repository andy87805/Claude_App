import { addDays, gridWeeks, nowInTaipei } from '@/lib/dates'
import { brief, expand, type CalEvent } from '@/lib/events'
import { allHolidays } from '@/lib/holidays'
import { kinds, readPrefs } from '@/lib/prefs'
import type { Names } from '@/lib/naming'
import { json, rpc } from '@/lib/server'

/** 給桌面小工具的資料：這個月的月曆和之後兩個多月，離線時換月也還有東西看 */
export async function GET(req: Request): Promise<Response> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const [{ status, data }, saved, names, holidays] = await Promise.all([rpc<CalEvent[]>('list_events', { token }), rpc('get_prefs', { token }), rpc<Names>('get_names', { token }), allHolidays()])
  if (status !== 200 || !data) return json({ error: status }, status)
  const prefs = readPrefs(saved.data)
  const from = addDays(gridWeeks(nowInTaipei().date)[0], -6)
  const to = addDays(from, 110)
  return json({
    events: expand(data, from, to).slice(0, 1500).map((o) => brief(o, names.data ?? {})),
    holidays: Object.fromEntries(Object.entries(holidays).filter(([d]) => d >= from && d <= to)), monday: prefs.monday, kinds: kinds(prefs),
  })
}
