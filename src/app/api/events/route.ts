import { asUser, body, json, remember, rpc, token } from '@/lib/server'

export async function GET(): Promise<Response> {
  const mine = await token()
  const { status, data } = mine ? await rpc('list_events', { token: mine }) : { status: 401, data: null }
  if (status === 200) {
    await remember(mine) // 常用就不會過期
    return json({ data })
  }
  return json({ error: status, setup: status === 401 && (await rpc<boolean>('needs_setup')).data === true }, status)
}

/** 新增；有 id 是修改；有 skip 是重複行程「只改這一次」 */
export async function POST(req: Request): Promise<Response> {
  const { event, id, skip } = await body(req)
  if (skip) return asUser('skip_event', { event_id: skip.id, on_date: skip.date, replacement: event })
  return asUser('save_event', { event, event_id: id ?? null })
}

/** 刪除；有 date 是重複行程「只刪這一次」 */
export async function DELETE(req: Request): Promise<Response> {
  const { id, date } = await body(req)
  return date ? asUser('skip_event', { event_id: id, on_date: date, replacement: null }) : asUser('delete_event', { event_id: id })
}
