import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { localEnv } from '../localEnv'
import { makeFamily } from './sql'

const env = localEnv()

export async function newUser(): Promise<SupabaseClient> {
  const client = createClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signInAnonymously()
  if (error) throw error
  return client
}

/** 沒有登入的人 */
export const anon = () => createClient(env.url, env.key, { auth: { persistSession: false } })

export type NewTrip = { tripId: string; inviteCode: string; password: string; people: Record<string, string> }
export type Home = { me: string | null; people: { id: string; name: string; avatarRev: number }[] }

/** 用家庭密碼登入，並選自己是誰。回傳名字 → 家人編號 */
export async function enter(user: SupabaseClient, password: string, who: string): Promise<Record<string, string>> {
  const result = await call<string>(user, 'enter_family', { p_password: password })
  if (result !== 'ok') throw new Error(`登入失敗：${result}`)
  const home = await call<Home>(user, 'family_home', {})
  const people = Object.fromEntries(home.people.map((p) => [p.name, p.id]))
  await call(user, 'choose_person', { p_person: people[who] })
  return people
}

export const create = (user: SupabaseClient, going: string[], change: Record<string, unknown> = {}) =>
  call<string>(user, 'create_trip', { p_name: '測試旅程', p_start: '2027-02-10', p_end: '2027-02-12', p_tz: 'Asia/Taipei', p_going: going, ...change })

/** 新的家庭：user 是甲，others 是其他家人；全部都去，並產生客人連結 */
export async function newTrip(user: SupabaseClient, others: string[] = []): Promise<NewTrip> {
  const password = makeFamily(['甲', ...others])
  const people = await enter(user, password, '甲')
  const tripId = await create(user, Object.values(people))
  return { tripId, password, people, inviteCode: await call(user, 'rotate_invite', { p_trip: tripId }) }
}

/** 呼叫函式；失敗時丟出錯誤代碼 */
export async function call<T = any>(user: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await user.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

/** 客人用連結加入；member 是以前加入過的自己 */
export const join = (user: SupabaseClient, code: string, who: { member?: string; name?: string; avatar?: string }) =>
  call<string>(user, 'join_trip', { p_code: code, p_member: who.member ?? null, p_name: who.name ?? null, p_avatar: who.avatar ?? null })

/** 加入旅程的即時頻道；got 會收集收到的廣播內容 */
export async function listen(user: SupabaseClient, tripId: string) {
  const got: Record<string, unknown>[] = []
  await user.realtime.setAuth()
  const channel = user.channel(`trip:${tripId}`, { config: { private: true } })
  channel.on('broadcast', { event: 'change' }, (m) => got.push(m.payload))
  const status = await new Promise<string>((resolve) => channel.subscribe((s) => resolve(s)))
  return { got, status, close: () => user.removeAllChannels() }
}
