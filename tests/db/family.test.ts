import type { Member, Snapshot } from '@/lib/types'
import { call, create, enter, type Home, join, newTrip, newUser } from './helpers'
import { makeFamily, quote, sql } from './sql'

const png = (n: number) => 'data:image/png;base64,' + 'A'.repeat(n)
const login = (u: Awaited<ReturnType<typeof newUser>>, p_password: string) => call<string>(u, 'enter_family', { p_password })
const home = (u: Awaited<ReturnType<typeof newUser>>) => call<Home | null>(u, 'family_home', {})
const names = (s: { name: string }[]) => s.map((m) => m.name)
/** 把這支手機上次打開的時間往前移 */
const lastSeen = async (u: Awaited<ReturnType<typeof newUser>>, days: number) => {
  const { data } = await u.auth.getUser()
  sql(`update public.family_sessions set seen_at = now() - interval '${days} days' where user_id = ${quote(data.user!.id)}`)
}

test('輸入密碼、選自己之後，看得到全家的所有旅程', async () => {
  const a = await newUser()
  const { password, people, tripId } = await newTrip(a, ['乙'])
  const second = await create(a, [people['甲']!], { p_name: '第二趟', p_start: '2027-03-01', p_end: '2027-03-01' })
  const b = await newUser()
  expect(await home(b)).toBeNull()
  expect(await login(b, password)).toBe('ok')
  expect(await home(b)).toEqual({ me: null, people: [{ id: people['甲'], name: '甲', avatarRev: 0 }, { id: people['乙'], name: '乙', avatarRev: 0 }] })
  await call(b, 'choose_person', { p_person: people['乙'] })
  expect((await home(b))!.me).toBe(people['乙'])
  expect((await call(b, 'my_trips', {})).map((t: { id: string }) => t.id)).toEqual([tripId, second])
})

test('密碼不分大小寫，空白、連字號和全形都沒關係；錯的進不去', async () => {
  const password = makeFamily(['甲'])
  const u = await newUser()
  expect(await login(u, ` ${password.toUpperCase().replaceAll('-', ' ')} `)).toBe('ok')
  const wide = [...password].map((c) => (/[0-9a-z]/.test(c) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c)).join('')
  expect(await login(await newUser(), wide)).toBe('ok')
  const x = await newUser()
  for (const bad of ['', 'x', `${password}1`]) expect(await login(x, bad)).toBe('wrong')
  expect(await home(x)).toBeNull()
  expect(await call(x, 'my_trips', {})).toEqual([])
})

test('連續錯 5 次就暫停，對的密碼也要等；已經登入的手機不受影響', async () => {
  const a = await newUser()
  const { password, tripId } = await newTrip(a)
  const x = await newUser()
  // 同時送出也一樣算
  const tries = await Promise.all(Array.from({ length: 8 }, () => login(x, 'nope-nope')))
  expect(tries.filter((r) => r === 'wrong')).toHaveLength(5)
  expect(await login(x, password)).toBe('locked')
  expect((await call<Snapshot>(a, 'get_trip', { p_trip: tripId })).trip.name).toBe('測試旅程')
  const { data } = await x.auth.getUser()
  sql(`update private.login_misses set at = at - interval '16 minutes' where user_id = ${quote(data.user!.id)}`)
  expect(await login(x, password)).toBe('ok')
})

test('一個月內打開就自動延長；超過要再輸入密碼，但記得是誰', async () => {
  const a = await newUser()
  const { password, people, tripId } = await newTrip(a)
  await lastSeen(a, 29)
  expect((await home(a))!.me).toBe(people['甲'])
  await lastSeen(a, 29) // 上一次打開已經重新計算，所以再過 29 天還在
  expect(await home(a)).not.toBeNull()
  await lastSeen(a, 31)
  expect(await home(a)).toBeNull()
  await expect(call(a, 'get_trip', { p_trip: tripId })).rejects.toThrow('not_member')
  expect((await a.from('days').select('*')).data).toEqual([])
  await expect(call(a, 'choose_person', { p_person: people['甲'] })).rejects.toThrow('not_family')
  expect(await login(a, password)).toBe('ok')
  expect((await home(a))!.me).toBe(people['甲'])
})

test('延長真的有寫進去', async () => {
  const a = await newUser()
  await newTrip(a)
  await lastSeen(a, 29)
  await home(a)
  const { data } = await a.auth.getUser()
  expect(sql(`select seen_at > now() - interval '1 minute' from public.family_sessions where user_id = ${quote(data.user!.id)}`)).toBe('t')
})

test('換密碼：舊的失效；可以選擇讓其他手機登出', async () => {
  const [a, b] = [await newUser(), await newUser()]
  const { password, tripId } = await newTrip(a, ['乙'])
  await enter(b, password, '乙')
  const set = (p_new: string, p_sign_out: boolean) => call(b, 'set_password', { p_new, p_sign_out })
  await expect(set('short 1', false)).rejects.toThrow('invalid_input')
  const [one, two] = [`${password}-one`, `${password}-two`]
  await set(one, false)
  expect(await login(await newUser(), password)).toBe('wrong')
  expect(await home(a)).not.toBeNull()
  await set(two, true)
  expect(await home(b)).not.toBeNull()
  expect(await home(a)).toBeNull()
  await expect(call(a, 'get_trip', { p_trip: tripId })).rejects.toThrow('not_member')
  expect(await login(a, two)).toBe('ok')
  expect((await home(a))!.me).not.toBeNull()
})

test('家人的名字和大頭貼改一次，所有旅程都跟著變', async () => {
  const a = await newUser()
  const { password, people, tripId } = await newTrip(a, ['乙'])
  const second = await create(a, Object.values(people))
  const b = await newUser()
  await enter(b, password, '乙')
  const rev = async (t: string) => (await call<Snapshot>(a, 'get_trip', { p_trip: t })).trip.rev
  const before = [await rev(tripId), await rev(second)]
  await call(b, 'save_person', { p_person: people['乙'], p_name: ' 小乙 ', p_avatar: png(100) })
  expect([await rev(tripId), await rev(second)]).toEqual(before.map((r) => r + 1))
  for (const t of [tripId, second]) {
    const m = (await call<Snapshot>(a, 'get_trip', { p_trip: t })).members[1]!
    expect(m).toMatchObject({ name: '小乙', face: people['乙'], avatarRev: 1, guest: false })
  }
  expect(await call(a, 'get_faces', { p_ids: Object.values(people) })).toEqual({ [people['乙']!]: { rev: 1, data: png(100) } })
  await call(a, 'save_person', { p_person: people['乙'], p_name: '乙', p_avatar: null }) // 家人可以互相幫忙改
  for (const bad of [png(120_000), 'https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,"><script>'])
    await expect(call(b, 'save_person', { p_person: people['乙'], p_name: null, p_avatar: bad })).rejects.toThrow('invalid_input')
})

test('沒去的家人一樣能看能改，只是不在成員名單；至少要有一位家人去', async () => {
  const [a, b] = [await newUser(), await newUser()]
  const { password, people } = await newTrip(a, ['乙'])
  const tripId = await create(a, [people['甲']!])
  await enter(b, password, '乙')
  const s = await call<Snapshot>(b, 'get_trip', { p_trip: tripId })
  expect([names(s.members), names(s.away!)]).toEqual([['甲'], ['乙']])
  expect(s.me).toBe(s.away![0]!.id)
  await call(b, 'apply_op', { p_trip: tripId, p_id: crypto.randomUUID(), p_op: { t: 'trip.update', patch: { name: '乙改的' } } })
  const go = (m: Member, p_going: boolean) => call(b, 'set_going', { p_trip: tripId, p_member: m.id, p_going })
  await go(s.away![0]!, true)
  await go(s.members[0]!, false)
  const now = await call<Snapshot>(a, 'get_trip', { p_trip: tripId })
  expect([names(now.members), names(now.away!)]).toEqual([['乙'], ['甲']])
  expect(now.changes[0]!.memberName).toBe('乙')
  await expect(go(s.away![0]!, false)).rejects.toThrow('invalid_input')
  await expect(create(a, [])).rejects.toThrow('invalid_input')
})

test('不同家庭彼此看不到，也不能改', async () => {
  const [a, x] = [await newUser(), await newUser()]
  const { tripId, people, inviteCode } = await newTrip(a)
  const other = await newTrip(x)
  expect((await call(x, 'my_trips', {})).map((t: { id: string }) => t.id)).toEqual([other.tripId])
  await expect(call(x, 'get_trip', { p_trip: tripId })).rejects.toThrow('not_member')
  await expect(call(x, 'choose_person', { p_person: people['甲'] })).rejects.toThrow('not_family')
  await expect(call(x, 'save_person', { p_person: people['甲'], p_name: 'x', p_avatar: null })).rejects.toThrow('not_family')
  await expect(create(x, [people['甲']!])).rejects.toThrow('invalid_input')
  await call(a, 'save_person', { p_person: people['甲'], p_name: null, p_avatar: png(100) })
  expect(await call(x, 'get_faces', { p_ids: [people['甲']] })).toEqual({})
  // 別家的人用連結進來就是客人，不能管理
  await join(x, inviteCode, { name: '鄰居' })
  await expect(call(x, 'delete_trip', { p_trip: tripId })).rejects.toThrow('not_family')
})
