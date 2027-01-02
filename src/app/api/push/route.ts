import { asUser, body, json, rpc, token } from '@/lib/server'
import { newPushKeys, push, type ReminderData } from '@/lib/push'

/** 開啟通知要用的公開金鑰 */
export const GET = () => asUser('push_key', newPushKeys())

/** 登記這台裝置 */
export async function POST(req: Request): Promise<Response> {
  const { endpoint, keys } = await body(req)
  return asUser('save_device', { endpoint: String(endpoint), p256dh: String(keys?.p256dh), auth: String(keys?.auth), site: new URL(req.url).origin })
}

/** 傳一則測試通知到這台裝置 */
export async function PUT(req: Request): Promise<Response> {
  const { endpoint } = await body(req)
  const mine = await token()
  const { status, data } = await rpc<ReminderData>('reminder_data', { token: mine })
  const device = data?.devices.find((d) => d.endpoint === endpoint)
  if (status !== 200 || !data || !device) return json({ error: status === 200 ? 404 : status }, status === 200 ? 404 : status)
  const sent = await push(mine, data, device, { title: '通知可以用了', body: '行程開始前會像這樣提醒你。', day: '', tag: 'test' })
  return sent ? json({ data: true }) : json({ error: 'push' }, 502)
}

export const DELETE = async (req: Request) => asUser('drop_device', { endpoint: String((await body(req)).endpoint) })
