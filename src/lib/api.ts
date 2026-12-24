import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import { toApiError } from './apiError'
import type { Op, Snapshot } from './types'

export type NewTrip = { tripId: string; inviteCode: string; recoveryCode: string }
export type TripSummary = { id: string; name: string; startDate: string; endDate: string }
export type InviteInfo = {
  tripId: string
  tripName: string
  alreadyMember: boolean
  members: { id: string; name: string; isOwner: boolean; avatar: string | null }[]
}
export type Avatars = Record<string, { rev: number; data: string }>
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

export const createTrip = (t: { name: string; start: string; end: string; tz: string; myName: string; others: string[] }) =>
  call<NewTrip>('create_trip', {
    p_name: t.name, p_start: t.start, p_end: t.end, p_tz: t.tz, p_my_name: t.myName, p_others: t.others,
  })
export const getTrip = (tripId: string) => call<Snapshot>('get_trip', { p_trip: tripId })
export const myTrips = () => call<TripSummary[]>('my_trips')
export const peekInvite = (code: string) => call<InviteInfo>('peek_invite', { p_code: code })
export const joinTrip = (code: string, who: { memberId: string; recovery?: string } | { newName: string }) =>
  call<string>('join_trip', {
    p_code: code,
    p_member: 'memberId' in who ? who.memberId : null,
    p_new_name: 'newName' in who ? who.newName : null,
    p_recovery: ('memberId' in who && who.recovery) || null,
  })
export const rotateInvite = (tripId: string) => call<string>('rotate_invite', { p_trip: tripId })
/** 只有建立者能用；舊的救援碼立刻失效 */
export const newRecovery = (tripId: string) => call<string>('new_recovery', { p_trip: tripId })
/** 回傳新的邀請碼：舊連結同時失效，被移除的人才不能再進來 */
export const removeMember = (tripId: string, memberId: string) =>
  call<string>('remove_member', { p_trip: tripId, p_member: memberId })
export const deleteTrip = (tripId: string) => call<void>('delete_trip', { p_trip: tripId })
/** memberId 為 null 時新增一位；name 或 avatar 為 null 表示不變。回傳成員編號 */
export const saveMember = (tripId: string, memberId: string | null, name: string | null, avatar: string | null) =>
  call<string>('save_member', { p_trip: tripId, p_member: memberId, p_name: name, p_avatar: avatar })
export const getAvatars = (tripId: string, memberIds: string[]) =>
  call<Avatars>('get_avatars', { p_trip: tripId, p_members: memberIds })
export const sendOp = (tripId: string, id: string, op: Op) => call<number>('apply_op', { p_trip: tripId, p_id: id, p_op: op })
export const undoChange = (tripId: string, changeId: string, id: string, force: boolean) =>
  call<number>('undo_change', { p_trip: tripId, p_change: changeId, p_id: id, p_force: force })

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
