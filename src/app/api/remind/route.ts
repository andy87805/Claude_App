import { nowInTaipei } from '@/lib/dates'
import { dueReminders } from '@/lib/events'
import { push, type ReminderData } from '@/lib/push'
import { json, rpc } from '@/lib/server'
import { dueTodos, sayDue } from '@/lib/todos'

export const maxDuration = 30

/** 資料庫每分鐘來叫一次：把時間到了的提醒送到每台裝置 */
export async function POST(req: Request): Promise<Response> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { status, data } = await rpc<ReminderData>('reminder_data', { token })
  if (status !== 200 || !data) return json({ error: status }, status === 200 ? 404 : status)
  const now = nowInTaipei()
  const due = [
    ...dueReminders(data.events, now).map(({ occ, at, body }) => ({ id: occ.event.id, at, title: occ.title, body, day: occ.start })),
    ...dueTodos(data.todos, now).map(({ todo: t, at }) => ({ id: t.id, at, title: t.title, body: `提醒事項・${sayDue(t.due_date!, now.date)}${t.due_time ? ` ${t.due_time}` : ''}`, day: t.due_date!, todo: true })),
  ]
  const sent = await Promise.all(due.map(async ({ id, at, ...rest }) => {
    if ((await rpc<boolean>('claim_reminder', { token, event_id: id, moment: at })).data !== true) return 0
    const message = { ...rest, tag: `${id} ${at}` }
    return (await Promise.all(data.devices.map((d) => push(token, data, d, message)))).filter(Boolean).length
  }))
  return json({ sent: sent.reduce((a, b) => a + b, 0) })
}
