import { nowInTaipei } from '@/lib/dates'
import { dueReminders } from '@/lib/events'
import { push, type ReminderData } from '@/lib/push'
import { json, rpc } from '@/lib/server'

export const maxDuration = 30

/** 資料庫每分鐘來叫一次：把時間到了的提醒送到每台裝置 */
export async function POST(req: Request): Promise<Response> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { status, data } = await rpc<ReminderData>('reminder_data', { token })
  if (status !== 200 || !data) return json({ error: status }, status === 200 ? 404 : status)
  const sent = await Promise.all(dueReminders(data.events, nowInTaipei()).map(async ({ occ, at, body }) => {
    if ((await rpc<boolean>('claim_reminder', { token, event_id: occ.event.id, moment: at })).data !== true) return 0
    const message = { title: occ.event.title, body, day: occ.start, tag: `${occ.event.id} ${at}` }
    return (await Promise.all(data.devices.map((d) => push(token, data, d, message)))).filter(Boolean).length
  }))
  return json({ sent: sent.reduce((a, b) => a + b, 0) })
}
