import type { Member, Snapshot } from '@/lib/types'
import { call, join, listen, newTrip, newUser } from './helpers'

const png = (n: number) => 'data:image/png;base64,' + 'A'.repeat(n)

async function setup() {
  const a = await newUser()
  const trip = await newTrip(a, ['乙', '丙'])
  const get = (u = a) => call<Snapshot>(u, 'get_trip', { p_trip: trip.tripId })
  const [owner, yi, bing] = (await get()).members as [Member, Member, Member]
  return { a, ...trip, get, owner, yi, bing }
}

test('選「我是乙」就加入，換手機可以再選一次', async () => {
  const { inviteCode, yi, get } = await setup()
  const [phone, tablet] = [await newUser(), await newUser()]
  expect(await join(phone, inviteCode, { member: yi.id })).toBe(yi.id)
  expect(await join(tablet, inviteCode, { member: yi.id })).toBe(yi.id)
  const s = await get(tablet)
  expect(s.me).toBe(yi.id)
  expect(s.members.map((m) => m.joined)).toEqual([true, true, false])
})

test('已加入的人再點連結，不會變成第二個人', async () => {
  const { inviteCode, tripId, yi, get } = await setup()
  const b = await newUser()
  expect((await call(b, 'peek_invite', { p_code: inviteCode })).alreadyMember).toBe(false)
  await join(b, inviteCode, { member: yi.id })
  expect(await join(b, inviteCode, { name: '丁' })).toBe(yi.id)
  expect(await call(b, 'peek_invite', { p_code: inviteCode })).toMatchObject({ tripId, tripName: '測試旅程', alreadyMember: true })
  expect((await get()).members).toHaveLength(3)
})

test('同一支手機連按兩次加入，只會多一個人', async () => {
  const { inviteCode, get } = await setup()
  const b = await newUser()
  const ids = await Promise.all([1, 2, 3].map(() => join(b, inviteCode, { name: '丁' })))
  expect(new Set(ids).size).toBe(1)
  expect((await get()).members).toHaveLength(4)
})

test('不在名單上可以輸入名字加入', async () => {
  const { inviteCode, get } = await setup()
  await join(await newUser(), inviteCode, { name: ' 丁 ' })
  expect((await get()).members[3]).toMatchObject({ name: '丁', joined: true, isOwner: false })
})

test('第 11 位被拒絕', async () => {
  const a = await newUser()
  const t = await newTrip(a, Array.from({ length: 8 }, (_, i) => `家人${i}`))
  await join(await newUser(), t.inviteCode, { name: '第十位' })
  await expect(join(await newUser(), t.inviteCode, { name: '第十一位' })).rejects.toThrow('trip_full')
  await expect(
    call(a, 'save_member', { p_trip: t.tripId, p_member: null, p_name: '第十一位', p_avatar: null }),
  ).rejects.toThrow('trip_full')
})

test('冒用建立者要救援碼', async () => {
  const { inviteCode, recoveryCode, owner, get } = await setup()
  const x = await newUser()
  await expect(join(x, inviteCode, { member: owner.id })).rejects.toThrow('recovery_required')
  await expect(join(x, inviteCode, { member: owner.id, recovery: '0000-0000-0000-0000' })).rejects.toThrow('recovery_invalid')
  expect(await join(x, inviteCode, { member: owner.id, recovery: recoveryCode.toLowerCase().replaceAll('-', '') })).toBe(owner.id)
  expect((await get(x)).me).toBe(owner.id)
})

test('建立者可以換一組新的救援碼，舊的失效', async () => {
  const { a, tripId, inviteCode, recoveryCode, owner } = await setup()
  const fresh = await call<string>(a, 'new_recovery', { p_trip: tripId })
  expect(fresh).toMatch(/^([0-9A-Z]{4}-){3}[0-9A-Z]{4}$/)
  const x = await newUser()
  await expect(join(x, inviteCode, { member: owner.id, recovery: recoveryCode })).rejects.toThrow('recovery_invalid')
  expect(await join(x, inviteCode, { member: owner.id, recovery: fresh })).toBe(owner.id)
})

test('換新連結後舊的失效，已加入的人不受影響', async () => {
  const { a, tripId, inviteCode, yi, get } = await setup()
  const b = await newUser()
  await join(b, inviteCode, { member: yi.id })
  const fresh = await call<string>(a, 'rotate_invite', { p_trip: tripId })
  expect(fresh).toMatch(/^[0-9a-f]{32}$/)
  const c = await newUser()
  await expect(call(c, 'peek_invite', { p_code: inviteCode })).rejects.toThrow('invite_invalid')
  await expect(join(c, inviteCode, { name: '丁' })).rejects.toThrow('invite_invalid')
  expect((await call(c, 'peek_invite', { p_code: fresh })).tripName).toBe('測試旅程')
  expect((await get(b)).me).toBe(yi.id)
})

test('被移除的人立刻讀不到，也不出現在名單', async () => {
  const { a, tripId, inviteCode, owner, yi, get } = await setup()
  const b = await newUser()
  await join(b, inviteCode, { member: yi.id })
  const fresh = await call<string>(a, 'remove_member', { p_trip: tripId, p_member: yi.id })
  await expect(get(b)).rejects.toThrow('not_member')
  expect((await get()).members.map((m) => m.name)).toEqual(['甲', '丙'])
  // 連結同時換新，被移除的人不能用舊連結再進來
  await expect(join(b, inviteCode, { name: '又是乙' })).rejects.toThrow('invite_invalid')
  expect((await call(await newUser(), 'peek_invite', { p_code: fresh })).members).toHaveLength(2)
  await expect(join(await newUser(), fresh, { member: yi.id })).rejects.toThrow('invalid_input')
  await expect(call(a, 'remove_member', { p_trip: tripId, p_member: owner.id })).rejects.toThrow('invalid_input')
})

test('非建立者不能換連結、移除別人、刪除旅程、改別人的名字', async () => {
  const { tripId, inviteCode, yi, bing } = await setup()
  const b = await newUser()
  await join(b, inviteCode, { member: yi.id })
  const denied: [string, object][] = [
    ['rotate_invite', {}],
    ['new_recovery', {}],
    ['remove_member', { p_member: bing.id }],
    ['delete_trip', {}],
    ['save_member', { p_member: bing.id, p_name: 'x', p_avatar: null }],
    ['save_member', { p_member: null, p_name: 'x', p_avatar: null }],
  ]
  for (const [fn, args] of denied) {
    await expect(call(b, fn, { p_trip: tripId, ...args }), fn).rejects.toThrow('not_owner')
    await expect(call(await newUser(), fn, { p_trip: tripId, ...args }), fn).rejects.toThrow('not_member')
  }
})

test('建立者不能用自己的旅程去改別趟旅程的成員', async () => {
  const [one, two] = [await setup(), await setup()]
  await expect(call(one.a, 'remove_member', { p_trip: one.tripId, p_member: two.yi.id })).rejects.toThrow('invalid_input')
  await expect(
    call(one.a, 'save_member', { p_trip: one.tripId, p_member: two.yi.id, p_name: 'x', p_avatar: null }),
  ).rejects.toThrow('invalid_input')
  await expect(join(await newUser(), one.inviteCode, { member: two.yi.id })).rejects.toThrow('invalid_input')
  expect((await two.get()).members[1]!.name).toBe('乙')
})

test('大頭貼：太大或不是圖片被拒絕，存入後 avatarRev 加 1', async () => {
  const { tripId, inviteCode, yi, get } = await setup()
  const b = await newUser()
  await join(b, inviteCode, { member: yi.id })
  const save = (p_avatar: string) => call(b, 'save_member', { p_trip: tripId, p_member: yi.id, p_name: '乙', p_avatar })
  for (const bad of [png(120_000), 'https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,"><script>'])
    await expect(save(bad)).rejects.toThrow('invalid_input')
  await save(png(100))
  expect((await get()).members[1]!.avatarRev).toBe(1)
  await save(png(200))
  expect((await get()).members[1]!.avatarRev).toBe(2)
  expect(await call(b, 'get_avatars', { p_trip: tripId, p_members: null })).toEqual({ [yi.id]: { rev: 2, data: png(200) } })
  expect(await call(b, 'get_avatars', { p_trip: tripId, p_members: [] })).toEqual({})
  const peek = await call(await newUser(), 'peek_invite', { p_code: inviteCode })
  expect(peek.members[1]).toEqual({ id: yi.id, name: '乙', isOwner: false, avatar: png(200) })
  await expect(call(await newUser(), 'get_avatars', { p_trip: tripId, p_members: null })).rejects.toThrow('not_member')
})

test('刪除旅程後，大家都讀不到', async () => {
  const { a, tripId, inviteCode, yi, get } = await setup()
  const b = await newUser()
  await join(b, inviteCode, { member: yi.id })
  const phone = await listen(b, tripId)
  await call(a, 'delete_trip', { p_trip: tripId })
  await expect(get(b)).rejects.toThrow('not_member')
  expect(await call(a, 'my_trips', {})).toEqual([])
  await vi.waitFor(() => expect(phone.got).toHaveLength(1), 2000)
  await phone.close()
})

test('乙加入、改名字時，甲 2 秒內收到廣播，內容只有 { rev }；外人加入頻道得到 CHANNEL_ERROR', async () => {
  const { a, tripId, inviteCode, yi, get } = await setup()
  const phone = await listen(a, tripId)
  expect(phone.status).toBe('SUBSCRIBED')
  const b = await newUser()
  await join(b, inviteCode, { member: yi.id })
  await vi.waitFor(() => expect(phone.got).toHaveLength(1), 2000)
  await call(b, 'save_member', { p_trip: tripId, p_member: yi.id, p_name: '乙乙', p_avatar: null })
  await vi.waitFor(() => expect(phone.got).toHaveLength(2), 2000)
  const { rev } = (await get()).trip
  expect(phone.got.map(({ id, ...rest }) => rest)).toEqual([{ rev: rev - 1 }, { rev }])
  const x = await newUser()
  const outsider = await listen(x, tripId)
  expect(outsider.status).toBe('CHANNEL_ERROR')
  await Promise.all([phone.close(), outsider.close()])
})
