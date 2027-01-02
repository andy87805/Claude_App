import { addDays, gridWeeks, nowInTaipei } from '@/lib/dates'
import { expand, type CalEvent } from '@/lib/events'
import { json, rpc } from '@/lib/server'

/** 給桌面小工具的資料：這個月的月曆和之後兩個多月，離線時換月也還有東西看 */
export async function GET(req: Request): Promise<Response> {
  const key = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { status, data } = await rpc<CalEvent[]>('list_events', { token: key })
  if (status !== 200 || !data) return json({ error: status }, status)
  const from = gridWeeks(nowInTaipei().date)[0]
  const events = expand(data, from, addDays(from, 100)).slice(0, 1500)
  return json({ events: events.map(({ event: e, start, end }) => ({ title: e.title.slice(0, 30), start, end, time: e.start_time, until: e.end_time, kind: e.category })) })
}
