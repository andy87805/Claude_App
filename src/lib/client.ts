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
  save: (event: Draft, id?: string) => send('POST', '/api/events', { event, id }),
  replaceOnce: (event: Draft, id: string, date: string) => send('POST', '/api/events', { event, skip: { id, date } }),
  remove: (id: string, date?: string) => send('DELETE', '/api/events', { id, date }),
  signIn: (password: string, code?: string) => send('POST', '/api/session', { password, code }),
  changePassword: (old_password: string, new_password: string) => send('PUT', '/api/session', { old_password, new_password }),
  async signOut() {
    await send('DELETE', '/api/session')
    localStorage.removeItem(SAVED)
  },
  keys: () => send<{ kind: KeyKind; created_at: string; used_at: string | null }[]>('GET', '/api/keys'),
  newKey: (kind: KeyKind) => send<{ key: string }>('POST', '/api/keys', { kind }).then((r) => r.key),
  revokeKey: (kind: KeyKind) => send('DELETE', '/api/keys', { kind }),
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
