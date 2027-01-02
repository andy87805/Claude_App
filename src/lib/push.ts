import { generateRequestDetails, generateVAPIDKeys } from 'web-push'
import { rpc } from '@/lib/server'
import type { CalEvent } from '@/lib/events'
import type { Todo } from '@/lib/todos'

export type Device = { endpoint: string; keys: { p256dh: string; auth: string } }
export type ReminderData = { site: string; public_key: string; private_key: string; devices: Device[]; events: CalEvent[]; todos: Todo[] }
export type Message = { title: string; body: string; day: string; tag: string; todo?: boolean }

export const newPushKeys = () => { const k = generateVAPIDKeys(); return { public_key: k.publicKey, private_key: k.privateKey } }

/** 把一則通知送到一台裝置，內容只有那台裝置解得開。裝置已經取消通知就從名單拿掉。有送到才回 true */
export async function push(token: string, data: ReminderData, device: Device, message: Message): Promise<boolean> {
  try {
    const { endpoint, method, headers, body } = generateRequestDetails(device, JSON.stringify(message), {
      TTL: 1800, urgency: 'high', vapidDetails: { subject: data.site, publicKey: data.public_key, privateKey: data.private_key },
    })
    for (let tries = 0; tries < 2; tries++) {
      const res = await fetch(endpoint, { method, headers: headers as Record<string, string>, body: new Uint8Array(body!), signal: AbortSignal.timeout(6000) }).catch(() => null)
      if (res?.ok) return true
      if (res?.status === 404 || res?.status === 410) {
        await rpc('drop_device', { token, endpoint: device.endpoint })
        return false
      }
      console.error('push', res?.status ?? '連不上') // 不記網址，那是裝置的識別碼
      if (res && res.status < 500 && res.status !== 429) return false
    }
  } catch (e) {
    console.error('push', e instanceof Error ? e.name : '')
  }
  return false
}
