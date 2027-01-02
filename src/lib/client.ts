import type { CalEvent, Draft } from '@/lib/events'

const SAVED = 'events'
export type KeyKind = 'widget' | 'siri' | 'claude'

export class ApiError extends Error {
  constructor(public status: number, public reason: string, public setup = false) { super(reason) }
}

async function send<T>(method: string, path: string, data?: object): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(12_000),
      ...(data && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }),
    })
  } catch {
    throw new ApiError(0, 'offline')
  }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, String(out.error ?? res.status), out.setup)
  return out.data
}

export const api = {
  async events(): Promise<CalEvent[]> {
    const list = await send<CalEvent[]>('GET', '/api/events')
    try { localStorage.setItem(SAVED, JSON.stringify(list)) } catch { /* 存不下就算了，只是離線時看不到 */ }
    return list
  },
  save: (event: Draft & { skips?: string[] }, id?: string) => send('POST', '/api/events', { event, id }),
  replaceOnce: (event: Draft, id: string, date: string) => send('POST', '/api/events', { event, skip: { id, date } }),
  remove: (id: string, date?: string) => send('DELETE', '/api/events', { id, date }),
  signIn: (password: string, code?: string) => send('POST', '/api/session', { password, code }),
  changePassword: (old_password: string, new_password: string) => send('PUT', '/api/session', { old_password, new_password }),
  async signOut() {
    await push.off().catch(() => {}) // 登出後不再收到這個帳號的提醒
    await send('DELETE', '/api/session')
    localStorage.removeItem(SAVED)
  },
  keys: () => send<{ kind: KeyKind; created_at: string; used_at: string | null }[]>('GET', '/api/keys'),
  newKey: (kind: KeyKind) => send<{ key: string }>('POST', '/api/keys', { kind }).then((r) => r.key),
  revokeKey: (kind: KeyKind) => send('DELETE', '/api/keys', { kind }),
}

export type PushState = 'none' | 'denied' | 'off' | 'on'
const subscription = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription()
const register = (s: PushSubscription) => send('POST', '/api/push', s.toJSON())

/** 這台裝置的通知 */
export const push = {
  async state(): Promise<PushState> {
    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return 'none'
    if (Notification.permission === 'denied') return 'denied'
    return Notification.permission === 'granted' && (await subscription()) ? 'on' : 'off'
  },
  async on() {
    // iPhone 規定要按了按鈕才能問，所以先問再做別的
    if ((await Notification.requestPermission()) !== 'granted') return
    const key = await send<string>('GET', '/api/push')
    const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    await register(await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }))
  },
  async off() {
    const s = await subscription()
    if (!s) return
    await send('DELETE', '/api/push', { endpoint: s.endpoint })
    await s.unsubscribe()
  },
  /** 重新登入後，伺服器已經忘記這台裝置，所以每次打開都再登記一次 */
  async renew() {
    const s = await subscription()
    if (s) await register(s)
  },
  test: async () => send('PUT', '/api/push', { endpoint: (await subscription())?.endpoint }),
}

/** 國定假日。先用程式裡的，再換成伺服器上最新的 */
export const holidays = () => send<Record<string, string>>('GET', '/api/holidays')

/** 把檔案交給使用者：手機用分享選單，電腦直接下載 */
export async function giveFile(file: File): Promise<void> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    return navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') throw e })
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** 上次存在手機裡的行程，離線或剛打開時先顯示 */
export function savedEvents(): CalEvent[] {
  try { return JSON.parse(localStorage.getItem(SAVED) ?? '[]') } catch { return [] }
}

export const explain = (e: unknown): string => {
  const reason = e instanceof ApiError ? e.reason : ''
  return {
    offline: '沒有網路，請連上網路再試。', wrong: '密碼不對。', locked: '猜錯太多次，請 15 分鐘後再試。',
    401: '登入過期了，請關掉重開再登入。', short: '密碼至少要 8 個字。', code: '開通連結已經用過或不完整。', 400: '內容有問題，請檢查日期和時間。', 404: '這個行程已經被刪掉了。',
  }[reason] ?? '連不上伺服器，請稍後再試。'
}
