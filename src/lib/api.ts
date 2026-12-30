import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import { toApiError } from './apiError'
import { findMapsLink, isShortLink, type PlaceAnswer, readMapsUrl } from './mapsLink'
import type { TrafficAnswer } from './traffic'
import type { PageAnswer } from './photos'
import type { ReadAnswer } from './reading'
import type { At, Op, Photo, Snapshot } from './types'

/** tz、place、country 用來決定國旗 */
export type TripSummary = { id: string; name: string; startDate: string; endDate: string; tz?: string; place?: string; country?: string }
/** 最近刪除的旅程；daysLeft 天內還能救回 */
export type Trashed = TripSummary & { daysLeft: number }
/** guests 是以前用這條連結加入過的客人 */
export type InviteInfo = {
  tripId: string
  tripName: string
  alreadyMember: boolean
  guests: { id: string; name: string; avatar: string | null }[]
}
/** 這支手機要收哪些通知 */
/** quiet：「家人改了行程」幾點到幾點不吵 [平日開始, 平日結束, 假日開始, 假日結束]，空的是整晚都通知 */
export type PushOn = { tomorrow: boolean; soon: boolean; edits: boolean; quiet: number[] }
export type Person = { id: string; name: string; avatarRev: number }
/** me 為 null 表示還沒選自己是誰 */
export type Family = { me: string | null; people: Person[] }
/** 大頭貼編號 → 圖片 */
export type Faces = Record<string, { rev: number; data: string }>
export type TripEvents = {
  onChange(rev: number): void
  onOnline(memberIds: string[]): void
  onStatus(up: boolean): void
  /** 還沒連上就失敗，不會自動重連 */
  onFailed(): void
}

/** 訊號不好時，不要讓一個請求卡住好幾分鐘 */
const TIMEOUT_MS = 15_000

let client: SupabaseClient | null = null
function supabase(): SupabaseClient {
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: {
      fetch: (input, init) => {
        const timeout = AbortSignal.timeout(TIMEOUT_MS)
        return fetch(input, {
          ...init,
          signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
          // 剛改完就關掉網頁時，仍然把修改送完
          keepalive: String(input).endsWith('/rpc/apply_op'),
        })
      },
    },
  })
  return client
}

/** 這支手機用過了嗎？只看不登入，避免每個路過首頁的人都多一個身分 */
export async function isSignedIn(): Promise<boolean> {
  const { data, error } = await supabase().auth.getSession()
  if (error) throw toApiError(error.message, error.status ?? 0)
  return data.session !== null
}

let signingIn: Promise<void> | null = null
/** 沒有帳號密碼：第一次使用時，替這支手機建立一個匿名身分，之後一直沿用 */
export function ensureSignedIn(): Promise<void> {
  signingIn ??= (async () => {
    const { auth } = supabase()
    const { data, error } = await auth.getSession()
    // 有舊身分但暫時換不到新憑證時不能重新登入，否則會變成另一個人
    if (error) throw toApiError(error.message, error.status ?? 0)
    if (data.session) return
    const created = await auth.signInAnonymously()
    if (created.error) throw toApiError(created.error.message, created.error.status ?? 0)
  })().finally(() => {
    signingIn = null
  })
  return signingIn
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await ensureSignedIn()
  const { data, error, status } = await supabase().rpc(fn, args)
  if (error) throw toApiError(error.message, status)
  return data as T
}

export const enterFamily = (password: string) => call<'ok' | 'wrong' | 'locked'>('enter_family', { p_password: password })
/** 不是家人，或超過一個月沒打開時為 null。每次呼叫都重新計算一個月 */
export const familyHome = () => call<Family | null>('family_home')
export const choosePerson = (personId: string) => call<void>('choose_person', { p_person: personId })
/** name 或 avatar 為 null 表示不變 */
export const savePerson = (personId: string, name: string | null, avatar: string | null) =>
  call<void>('save_person', { p_person: personId, p_name: name, p_avatar: avatar })
export const setPassword = (password: string, signOut: boolean) => call<void>('set_password', { p_new: password, p_sign_out: signOut })
export const getFaces = (ids: string[]) => call<Faces>('get_faces', { p_ids: ids })

/** going 是要去的家人。回傳旅程編號 */
export const createTrip = (t: { name: string; start: string; end: string; tz: string; place: string; country: string; going: string[] }) =>
  call<string>('create_trip', { p_name: t.name, p_start: t.start, p_end: t.end, p_tz: t.tz, p_place: t.place, p_country: t.country, p_going: t.going })
export const getTrip = (tripId: string) => call<Snapshot>('get_trip', { p_trip: tripId })
export const myTrips = () => call<TripSummary[]>('my_trips')
export const deleteTrip = (tripId: string) => call<void>('delete_trip', { p_trip: tripId })
export const trashedTrips = () => call<Trashed[]>('trashed_trips')
export const restoreTrip = (tripId: string) => call<void>('restore_trip', { p_trip: tripId })
export const setGoing = (tripId: string, memberId: string, going: boolean) =>
  call<void>('set_going', { p_trip: tripId, p_member: memberId, p_going: going })

export const getInvite = (tripId: string) => call<string | null>('get_invite', { p_trip: tripId })
export const rotateInvite = (tripId: string) => call<string>('rotate_invite', { p_trip: tripId })
export const peekInvite = (code: string) => call<InviteInfo>('peek_invite', { p_code: code })
export const joinTrip = (code: string, who: { memberId: string } | { name: string; avatar: string | null }) =>
  call<string>('join_trip', {
    p_code: code,
    p_member: 'memberId' in who ? who.memberId : null,
    p_name: 'name' in who ? who.name : null,
    p_avatar: 'name' in who ? who.avatar : null,
  })
/** 改客人的名字或大頭貼；null 表示不變 */
export const saveGuest = (tripId: string, memberId: string, name: string | null, avatar: string | null) =>
  call<void>('save_member', { p_trip: tripId, p_member: memberId, p_name: name, p_avatar: avatar })
/** 移除客人。回傳新的邀請碼：舊連結同時失效，被移除的人才不能再進來 */
export const removeGuest = (tripId: string, memberId: string) => call<string>('remove_member', { p_trip: tripId, p_member: memberId })

/** 手機通知：給手機訂閱用的公開金鑰 */
export const pushKey = () => call<string | null>('push_public_key')
export const getPush = (endpoint: string) => call<PushOn>('get_push', { p_endpoint: endpoint })
/** 三個都關就刪掉這支手機。quiet 可能沒有：舊版存在手機裡的設定，伺服器會照原本的 */
export const setPush = (sub: { endpoint: string; p256dh: string; auth: string }, on: PushOn) =>
  call<void>('set_push', { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_tomorrow: on.tomorrow, p_soon: on.soon, p_edits: on.edits, p_quiet: on.quiet })

export const sendOp = (tripId: string, id: string, op: Op) => call<number>('apply_op', { p_trip: tripId, p_id: id, p_op: op })
export const undoChange = (tripId: string, changeId: string, id: string, force: boolean) =>
  call<number>('undo_change', { p_trip: tripId, p_change: changeId, p_id: id, p_force: force })

/** 存地點在地圖上的位置。name 是查的時候的名稱；沒存（家人先存了、剛改名或刪除）時回傳 false。replace：蓋掉舊的 */
export const placeStop = (tripId: string, stop: { id: string; name: string }, at: At, replace: boolean) =>
  call<boolean>('place_stop', { p_trip: tripId, p_stop: stop.id, p_name: stop.name, p_lat: at.lat, p_lon: at.lon, p_pinned: at.pinned, p_replace: replace })

/** 存自動找到的照片。已經有照片、剛改名或刪除時不存，回傳 false */
export const photoStop = (tripId: string, stop: { id: string; name: string }, photo: Photo) =>
  call<boolean>('photo_stop', { p_trip: tripId, p_stop: stop.id, p_name: stop.name, p_photo: photo })

/** 貼上的 Google 地圖連結是哪個地點。長連結自己就讀得出來，短的才問伺服器 */
export async function askMapsLink(tripId: string, link: string): Promise<PlaceAnswer> {
  const long = findMapsLink(link)
  if (long && !isShortLink(new URL(long))) {
    const place = readMapsUrl(new URL(long))
    return place ? { ok: true, place } : { ok: false, why: 'none' }
  }
  try {
    const { data } = await supabase().auth.getSession()
    const res = await fetch('/api/place', {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ tripId, url: link }),
    })
    return (await res.json()) as PlaceAnswer
  } catch {
    return { ok: false, why: 'failed' }
  }
}

/** 地點在當地叫什麼。問不到就是空的 */
export async function askLocalNames(tripId: string, name: string): Promise<string[]> {
  try {
    const { data } = await supabase().auth.getSession()
    const res = await fetch('/api/local-name', {
      method: 'POST', signal: AbortSignal.timeout(25_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ tripId, name }),
    })
    return ((await res.json()) as { names: string[] }).names ?? []
  } catch {
    return []
  }
}

/** 請我們的伺服器去讀貼上的網頁，找裡面的照片 */
export async function askPage(tripId: string, url: string): Promise<PageAnswer> {
  try {
    const { data } = await supabase().auth.getSession()
    const res = await fetch('/api/photo', {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ tripId, url }),
    })
    return (await res.json()) as PageAnswer
  } catch {
    return { ok: false, why: 'failed' }
  }
}

/** 查當天每段開車要多久。由我們的伺服器去查，金鑰才不會外流 */
export async function askTraffic(tripId: string, dayId: string): Promise<TrafficAnswer> {
  try {
    const { data } = await supabase().auth.getSession()
    const res = await fetch('/api/traffic', {
      method: 'POST', signal: AbortSignal.timeout(60_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ tripId, dayId }),
    })
    return (await res.json()) as TrafficAnswer
  } catch {
    return { ok: false, why: 'failed' }
  }
}

/** 從文字或照片讀出航班、住宿和行程。由我們的伺服器去問 AI，金鑰才不會外流 */
export async function askReading(tripId: string, text: string, images: string[]): Promise<ReadAnswer> {
  try {
    const { data } = await supabase().auth.getSession()
    const res = await fetch('/api/read', {
      method: 'POST', signal: AbortSignal.timeout(115_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ tripId, text, images }),
    })
    return (await res.json()) as ReadAnswer
  } catch {
    return { ok: false, why: 'failed' }
  }
}

let leaving: Promise<unknown> = Promise.resolve()

/** 訂閱旅程的即時頻道。斷線會自動重連，每次連上都會呼叫 onStatus(true) */
export function subscribeTrip(tripId: string, me: string, events: TripEvents): () => void {
  let channel: RealtimeChannel | null = null
  let stopped = false
  const start = async () => {
    await leaving // 同名頻道要先完全離開，才能重新加入
    await ensureSignedIn()
    await supabase().realtime.setAuth()
    if (stopped) return
    const c = supabase().channel(`trip:${tripId}`, { config: { private: true, presence: { key: me } } })
    channel = c
    c.on('broadcast', { event: 'change' }, ({ payload }) => events.onChange(payload.rev))
      .on('presence', { event: 'sync' }, () => events.onOnline(Object.keys(c.presenceState())))
      .subscribe((status) => {
        if (stopped) return
        events.onStatus(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') void c.track({})
      })
  }
  start().catch(() => !stopped && events.onFailed())
  return () => {
    stopped = true
    if (channel) leaving = supabase().removeChannel(channel).catch(() => {})
  }
}
