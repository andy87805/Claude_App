import { getPush, pushKey, type PushOn, setPush } from './api'

export const ALL_OFF: PushOn = { tomorrow: false, soon: false, edits: false, quiet: [22, 7, 22, 7] }
/** 幾點，寫成平常說的樣子 */
export const hourName = (h: number) => (h === 0 ? '半夜 12 點' : h === 12 ? '中午 12 點' : `${h < 6 ? '凌晨' : h < 12 ? '早上' : h < 18 ? '下午' : '晚上'} ${h % 12} 點`)
const any = (on: PushOn) => on.tomorrow || on.soon || on.edits
const KEY = 'push'

/** install：iPhone 要先加到主畫面才能收通知。blocked：手機的設定裡關掉了 */
export type PushState = 'ready' | 'install' | 'blocked' | 'unsupported'
export function pushState(): PushState {
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (apple && !matchMedia('(display-mode: standalone)').matches) return 'install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  return Notification.permission === 'denied' ? 'blocked' : 'ready'
}

const registration = async () => (await navigator.serviceWorker.getRegistration()) ?? null
const fieldsOf = (sub: PushSubscription) => {
  const { p256dh, auth } = sub.toJSON().keys!
  return { endpoint: sub.endpoint, p256dh: p256dh!, auth: auth! }
}

/** 這支手機現在開了哪些 */
export async function readPush(): Promise<PushOn> {
  const sub = await (await registration())?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? getPush(sub.endpoint) : ALL_OFF
}

/** 要由使用者點擊觸發，手機才會問要不要允許 */
export async function savePush(on: PushOn): Promise<'ok' | 'denied'> {
  if (any(on) && (await Notification.requestPermission()) !== 'granted') return 'denied'
  const manager = (await registration())!.pushManager
  let sub = await manager.getSubscription()
  if (!any(on)) {
    if (sub) await setPush(fieldsOf(sub), on)
    await sub?.unsubscribe()
    localStorage.removeItem(KEY)
    return 'ok'
  }
  sub ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey: (await pushKey())! })
  await setPush(fieldsOf(sub), on)
  localStorage.setItem(KEY, JSON.stringify({ endpoint: sub.endpoint, on }))
  return 'ok'
}

/** 手機偶爾會自己換掉訂閱。每次打開時檢查，換了就重新登記，才不會默默收不到 */
export async function keepPush(): Promise<void> {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { endpoint: string; on: PushOn } | null
  if (!saved || pushState() !== 'ready' || Notification.permission !== 'granted') return
  const sub = await (await registration())?.pushManager.getSubscription()
  if (sub?.endpoint !== saved.endpoint) await savePush(saved.on)
}
