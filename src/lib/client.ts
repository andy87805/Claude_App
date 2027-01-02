import { applyChange, applyTodo, isTodo, type Change, type TodoChange } from '@/lib/changes'
import type { CalEvent } from '@/lib/events'
import type { Names } from '@/lib/naming'
import { readPrefs, type Prefs } from '@/lib/prefs'
import type { Todo } from '@/lib/todos'

const SAVED = 'events'
const PREFS = 'prefs'
const NAMES = 'names'
const TODOS = 'todos'
export type KeyKind = 'widget' | 'siri' | 'claude' | 'feed'

export class ApiError extends Error {
  constructor(public status: number, public reason: string, public setup = false) { super(reason) }
}

async function ask<T>(method: string, path: string, data?: object, wait = 12_000): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(wait),
      ...(data && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }),
    })
  } catch {
    throw new ApiError(0, 'offline')
  }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, String(out.error ?? res.status), out.setup)
  return out
}
const send = <T,>(method: string, path: string, data?: object, wait?: number) => ask<{ data: T }>(method, path, data, wait).then((r) => r.data)

/** 存不下就算了，只是離線時看不到 */
const store = (name: string, value: unknown) => { try { localStorage.setItem(name, JSON.stringify(value)) } catch { /* 滿了 */ } }
const read = <T,>(name: string, none: T): T => { try { return JSON.parse(localStorage.getItem(name) ?? 'null') ?? none } catch { return none } }

// ---- 變更：連得上就直接送，連不上就先排隊 ----
const QUEUE = 'waiting'
type Any = Change | TodoChange
export const waiting = (): Any[] => read<Any[]>(QUEUE, [])
const keep = (list: Any[]) => (list.length ? localStorage.setItem(QUEUE, JSON.stringify(list)) : localStorage.removeItem(QUEUE))

/** 訊號不好時不要等太久：其實有送到也沒關係，之後重送結果一樣 */
async function post(c: Any): Promise<void> {
  if (isTodo(c)) {
    await (c.kind === 'todo' ? send('PUT', '/api/todos', { todo: c.todo }, 7000) : send('DELETE', '/api/todos', { id: c.id }, 7000))
    return store(TODOS, applyTodo(read<Todo[]>(TODOS, []), c))
  }
  const [method, data] = c.kind === 'remove' ? ['DELETE', { id: c.id, date: c.date }]
    : c.kind === 'restore' ? ['PUT', { id: c.event.id, date: c.date }]
    : c.kind === 'once' ? ['POST', { event: c.event, skip: { id: c.id, date: c.date } }]
    : ['POST', { event: c.event, ...(c.kind === 'edit' && { id: c.event.id }) }]
  await send(method as string, '/api/events', data as object, 7000)
  store(SAVED, applyChange(read<CalEvent[]>(SAVED, []), c)) // 存在手機裡的也跟著改
}

// 一次只做一件，順序才不會亂
let last: Promise<unknown> = Promise.resolve()
let version = 0 // 每次變更加一。讀到一半時又改了東西，讀到的就是舊的
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = last.then(job)
  last = mine.catch(() => {})
  return mine
}

/** 把排隊的照順序補送。回傳伺服器不收的（例如行程已經在別台刪掉），那幾個就放棄 */
async function flush(): Promise<Any[]> {
  const lost: Any[] = []
  for (let c = waiting()[0]; c; c = waiting()[0]) {
    try { await post(c) } catch (e) {
      if (!(e instanceof ApiError && (e.status === 400 || e.status === 404))) throw e
      lost.push(c)
    }
    keep(waiting().slice(1))
  }
  return lost
}

export const api = {
  /** events 是 null 代表讀到一半又有新的變更，這次讀到的不算。naming 是有名稱正在請 AI 縮短，過幾秒再讀一次就有 */
  async events(): Promise<{ events: CalEvent[] | null; prefs: Prefs | null; names: Names | null; naming: boolean; todos: Todo[] | null; lost: Any[] }> {
    const lost = await inTurn(flush)
    const at = version
    const { data, prefs, names = null, naming = false, todos = null } = await ask<{ data: CalEvent[]; todos?: Todo[]; prefs?: unknown; names?: Names; naming?: boolean }>('GET', '/api/events')
    if (names) store(NAMES, names)
    if (at !== version) return { events: null, prefs: null, names, naming, todos: null, lost }
    store(SAVED, data)
    if (prefs) store(PREFS, prefs)
    if (todos) store(TODOS, todos)
    return { events: data, prefs: prefs ? readPrefs(prefs) : null, names, naming, todos, lost }
  },
  /** 回傳 false 代表沒有網路，先存在這台裝置 */
  change: (c: Any) => inTurn(async () => {
    version++
    if (!waiting().length && navigator.onLine) {
      try { await post(c); return true } catch (e) { if (!(e instanceof ApiError && e.status === 0)) throw e }
    }
    keep([...waiting(), c])
    return false
  }),
  /** 規則不確定時請 AI 選分類 */
  sort: (title: string) => send<string | null>('POST', '/api/sort', { title }, 6000),
  deleted: () => send<CalEvent[]>('GET', '/api/trash'),
  savePrefs(p: Prefs) {
    version++
    return inTurn(() => send('PUT', '/api/prefs', p)).then(() => store(PREFS, p))
  },
  signIn: (password: string, code?: string) => send('POST', '/api/session', { password, code }),
  changePassword: (old_password: string, new_password: string) => send('PUT', '/api/session', { old_password, new_password }),
  async signOut() {
    await inTurn(flush) // 還沒上傳的先送完，送不完就先不登出
    await push.off().catch(() => {}) // 登出後不再收到這個帳號的提醒
    await send('DELETE', '/api/session')
    for (const name of [SAVED, QUEUE, NAMES, TODOS]) localStorage.removeItem(name)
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

/** 上次存在手機裡的行程，加上還沒上傳的變更。離線或剛打開時先顯示 */
export const savedEvents = (): CalEvent[] => waiting().filter((c) => !isTodo(c)).reduce(applyChange, read<CalEvent[]>(SAVED, []))
export const savedTodos = (): Todo[] => waiting().filter(isTodo).reduce(applyTodo, read<Todo[]>(TODOS, []))
export const savedNames = (): Names => read(NAMES, {})
export const savedPrefs = (): Prefs => readPrefs(read(PREFS, null))

// ---- 背景照片：只存在這台裝置，不上傳 ----
const PHOTO = '/背景照片'
export async function savedPhoto(): Promise<string | null> {
  const found = await (await caches.open('photo')).match(PHOTO)
  return found ? URL.createObjectURL(await found.blob()) : null
}
/** 縮小後存起來；null 是拿掉 */
export async function savePhoto(file: File | null): Promise<string | null> {
  const box = await caches.open('photo')
  if (!file) { await box.delete(PHOTO); return null }
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) })
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82))
  if (!small) throw new Error('photo')
  await box.put(PHOTO, new Response(small))
  return URL.createObjectURL(small)
}

export const explain = (e: unknown): string => {
  const reason = e instanceof ApiError ? e.reason : ''
  return {
    offline: '沒有網路，請連上網路再試。', wrong: '密碼不對。', locked: '猜錯太多次，請 15 分鐘後再試。',
    401: '登入過期了，請關掉重開再登入。', short: '密碼至少要 8 個字。', code: '開通連結已經用過或不完整。', 400: '內容有問題，請檢查日期和時間。', 404: '這個已經被刪掉了。',
  }[reason] ?? '連不上伺服器，請稍後再試。'
}
