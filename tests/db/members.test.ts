import type { Member, Snapshot } from '@/lib/types'
import { call, enter, join, listen, newTrip, newUser } from './helpers'

const png = (n: number) => 'data:image/png;base64,' + 'A'.repeat(n)

async function setup() {
  const a = await newUser()
  const trip = await newTrip(a, ['乙'])
  const get = (u = a) => call<Snapshot>(u, 'get_trip', { p_trip: trip.tripId })
  const [jia, yi] = (await get()).members as [Member, Member]
  return { a, ...trip, get, jia, yi }
}

test('客人用連結加入：自己取名字、放大頭貼', async () => {
  const { a, inviteCode, tripId, get } = await setup()
  const g = await newUser()
  expect(await call(g, 'peek_invite', { p_code: inviteCode })).toEqual({ tripId, tripName: '測試旅程', alreadyMember: false, guests: [] })
  const id = await join(g, inviteCode, { name: ' 朋友 ', avatar: png(100) })
  const s = await get(g)
  expect(s.me).toBe(id)
  expect(s.members[2]).toEqual({ id, name: '朋友', guest: true, face: id, seq: expect.any(Number), avatarRev: 1 })
  expect(await call(a, 'get_faces', { p_ids: [id] })).toEqual({ [id]: { rev: 1, data: png(100) } })
  await expect(join(await newUser(), inviteCode, { name: '壞圖', avatar: 'https://example.com/a.png' })).rejects.toThrow('invalid_input')
  await expect(join(await newUser(), inviteCode, { name: '  ' })).rejects.toThrow('invalid_input')
  expect((await get()).members).toHaveLength(3)
})

test('客人換手機，選原本的自己就回來；不能冒充家人', async () => {
  const { inviteCode, yi, get } = await setup()
  const id = await join(await newUser(), inviteCode, { name: '朋友' })
  const tablet = await newUser()
  expect((await call(tablet, 'peek_invite', { p_code: inviteCode })).guests).toEqual([{ id, name: '朋友', avatar: null }])
  await expect(join(tablet, inviteCode, { member: yi.id })).rejects.toThrow('invalid_input')
  expect(await join(tablet, inviteCode, { member: id })).toBe(id)
  expect((await get(tablet)).members).toHaveLength(3)
})

test('已經看得到的人再點連結，不會變成第二個人；連按也一樣', async () => {
  const { a, inviteCode, get, jia } = await setup()
  const g = await newUser()
  const ids = await Promise.all([1, 2, 3].map(() => join(g, inviteCode, { name: '朋友' })))
  expect(new Set(ids).size).toBe(1)
  expect((await call(g, 'peek_invite', { p_code: inviteCode })).alreadyMember).toBe(true)
  expect(await join(a, inviteCode, { name: '甲二' })).toBe(jia.id)
  expect((await get()).members).toHaveLength(3)
})

test('每趟最多 20 人，沒去的家人不算', async () => {
  const { a, tripId, inviteCode, yi } = await setup()
  await Promise.all(Array.from({ length: 18 }, async (_, i) => join(await newUser(), inviteCode, { name: `客人${i}` })))
  await expect(join(await newUser(), inviteCode, { name: '第 21 位' })).rejects.toThrow('trip_full')
  const go = (p_going: boolean) => call(a, 'set_going', { p_trip: tripId, p_member: yi.id, p_going })
  await go(false)
  await join(await newUser(), inviteCode, { name: '第 20 位' })
  await expect(go(true)).rejects.toThrow('trip_full')
})

test('每位家人看到同一條連結；換新後舊的失效，已加入的客人不受影響', async () => {
  const { a, tripId, password, inviteCode, get } = await setup()
  const [b, g] = [await newUser(), await newUser()]
  await enter(b, password, '乙')
  expect(await call(b, 'get_invite', { p_trip: tripId })).toBe(inviteCode)
  const id = await join(g, inviteCode, { name: '朋友' })
  const fresh = await call<string>(b, 'rotate_invite', { p_trip: tripId })
  expect(await call(a, 'get_invite', { p_trip: tripId })).toBe(fresh)
  await expect(call(await newUser(), 'peek_invite', { p_code: inviteCode })).rejects.toThrow('invite_invalid')
  await expect(join(await newUser(), inviteCode, { name: '丁' })).rejects.toThrow('invite_invalid')
  expect((await get(g)).me).toBe(id)
})

test('被移除的客人立刻看不到，舊連結也進不來', async () => {
  const { a, tripId, inviteCode, yi, get } = await setup()
  const g = await newUser()
  const id = await join(g, inviteCode, { name: '朋友', avatar: png(100) })
  const fresh = await call<string>(a, 'remove_member', { p_trip: tripId, p_member: id })
  await expect(get(g)).rejects.toThrow('not_member')
  expect((await get()).members.map((m) => m.name)).toEqual(['甲', '乙'])
  await expect(join(g, inviteCode, { name: '又是我' })).rejects.toThrow('invite_invalid')
  expect((await call(await newUser(), 'peek_invite', { p_code: fresh })).guests).toEqual([])
  await expect(join(await newUser(), fresh, { member: id })).rejects.toThrow('invalid_input')
  // 家人不能被移除，只能改成沒有去
  await expect(call(a, 'remove_member', { p_trip: tripId, p_member: yi.id })).rejects.toThrow('invalid_input')
})

test('客人不能管理旅程，只能改自己的名字和大頭貼', async () => {
  const { a, tripId, inviteCode, yi, people, get } = await setup()
  const [g, h] = [await newUser(), await newUser()]
  const id = await join(g, inviteCode, { name: '朋友' })
  const other = await join(h, inviteCode, { name: '另一位' })
  const denied: [string, object][] = [
    ['get_invite', {}],
    ['rotate_invite', {}],
    ['remove_member', { p_member: other }],
    ['set_going', { p_member: yi.id, p_going: false }],
    ['delete_trip', {}],
    ['save_member', { p_member: other, p_name: 'x', p_avatar: null }],
  ]
  for (const [fn, args] of denied) {
    await expect(call(g, fn, { p_trip: tripId, ...args }), fn).rejects.toThrow('not_family')
    await expect(call(await newUser(), fn, { p_trip: tripId, ...args }), fn).rejects.toThrow('not_member')
  }
  await expect(call(g, 'save_person', { p_person: people['乙'], p_name: 'x', p_avatar: null })).rejects.toThrow('not_family')
  await expect(call(g, 'set_password', { p_new: 'hello-hello', p_sign_out: true })).rejects.toThrow('not_family')
  await call(g, 'save_member', { p_trip: tripId, p_member: id, p_name: '好朋友', p_avatar: png(200) })
  await call(a, 'save_member', { p_trip: tripId, p_member: other, p_name: '家人改的', p_avatar: null })
  expect((await get()).members.slice(2).map((m) => [m.name, m.avatarRev])).toEqual([['好朋友', 1], ['家人改的', 0]])
})

test('客人看得到同行的人的大頭貼，看不到別趟旅程的客人', async () => {
  const [one, two] = [await setup(), await setup()]
  await call(one.a, 'save_person', { p_person: one.people['乙'], p_name: null, p_avatar: png(100) })
  const [g, h] = [await newUser(), await newUser()]
  const id = await join(g, one.inviteCode, { name: '朋友', avatar: png(200) })
  await join(h, two.inviteCode, { name: '別人' })
  expect(Object.keys(await call(g, 'get_faces', { p_ids: [one.people['乙'], id] })).sort()).toEqual([one.people['乙'], id].sort())
  expect(await call(h, 'get_faces', { p_ids: [one.people['乙'], id] })).toEqual({})
  await expect(call(two.a, 'remove_member', { p_trip: two.tripId, p_member: id })).rejects.toThrow('invalid_input')
  await expect(call(two.a, 'save_member', { p_trip: two.tripId, p_member: id, p_name: 'x', p_avatar: null })).rejects.toThrow('invalid_input')
})

test('刪除旅程後，大家都讀不到', async () => {
  const { tripId, password, inviteCode, get } = await setup()
  const [b, g] = [await newUser(), await newUser()]
  await enter(b, password, '乙')
  await join(g, inviteCode, { name: '朋友' })
  const phone = await listen(g, tripId)
  await call(b, 'delete_trip', { p_trip: tripId })
  for (const u of [b, g]) {
    await expect(get(u)).rejects.toThrow('not_member')
    expect(await call(u, 'my_trips', {})).toEqual([])
  }
  await vi.waitFor(() => expect(phone.got).toHaveLength(1), 2000)
  await phone.close()
})

test('客人加入、家人改名字時，2 秒內收到廣播，內容只有 { rev }；外人加入頻道得到 CHANNEL_ERROR', async () => {
  const { a, tripId, inviteCode, people, get } = await setup()
  const phone = await listen(a, tripId)
  expect(phone.status).toBe('SUBSCRIBED')
  await join(await newUser(), inviteCode, { name: '朋友' })
  await vi.waitFor(() => expect(phone.got).toHaveLength(1), 2000)
  await call(a, 'save_person', { p_person: people['乙'], p_name: '乙乙', p_avatar: null })
  await vi.waitFor(() => expect(phone.got).toHaveLength(2), 2000)
  const { rev } = (await get()).trip
  expect(phone.got.map(({ id, ...rest }) => rest)).toEqual([{ rev: rev - 1 }, { rev }])
  const outsider = await listen(await newUser(), tripId)
  expect(outsider.status).toBe('CHANNEL_ERROR')
  await Promise.all([phone.close(), outsider.close()])
})
