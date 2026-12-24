import type { Day, Member } from '@/lib/types'
import { newTrip, newUser } from './helpers'

test('建立旅程後，每一天和成員都在', async () => {
  const a = await newUser()
  const { tripId, inviteCode, recoveryCode } = await newTrip(a, ['乙', '丙'])
  const { data } = await a.rpc('get_trip', { p_trip: tripId })
  expect(data.trip).toMatchObject({ name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-12', tz: 'Asia/Taipei' })
  expect(data.days.map((d: Day) => d.date)).toEqual(['2027-02-10', '2027-02-11', '2027-02-12'])
  expect(data.days[0]).toMatchObject({ startMin: 540, mode: 'drive' })
  expect(data.members.map((m: Member) => [m.name, m.isOwner, m.joined])).toEqual([
    ['甲', true, true],
    ['乙', false, false],
    ['丙', false, false],
  ])
  expect(data.me).toBe(data.members[0].id)
  expect(inviteCode).toMatch(/^[0-9a-f]{32}$/)
  expect(recoveryCode).toMatch(/^([0-9A-F]{4}-){3}[0-9A-F]{4}$/)
})

test('外人讀不到任何資料', async () => {
  const { tripId } = await newTrip(await newUser())
  const x = await newUser()
  expect((await x.rpc('get_trip', { p_trip: tripId })).error?.message).toBe('not_member')
  const tables = ['trips', 'members', 'days', 'stops', 'legs', 'changes', 'member_avatars', 'member_sessions', 'invites', 'trip_recovery']
  for (const t of tables) expect((await x.from(t).select('*')).data ?? [], t).toEqual([])
})

test('成員讀不到邀請碼和救援碼的雜湊', async () => {
  const a = await newUser()
  await newTrip(a)
  expect((await a.from('members').select('*')).data).toHaveLength(1)
  for (const t of ['invites', 'trip_recovery']) expect((await a.from(t).select('*')).data ?? [], t).toEqual([])
})

test('成員也不能繞過函式直接寫入', async () => {
  const a = await newUser()
  const { tripId } = await newTrip(a)
  const r = await a.from('trips').update({ name: '被改了' }).eq('id', tripId)
  expect(r.error?.code).toBe('42501')
  expect((await a.rpc('get_trip', { p_trip: tripId })).data.trip.name).toBe('測試旅程')
})

test('my_trips 只列出自己的旅程', async () => {
  const [a, b] = [await newUser(), await newUser()]
  const mine = await newTrip(a)
  await newTrip(b)
  const { data } = await a.rpc('my_trips')
  expect(data).toEqual([{ id: mine.tripId, name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-12' }])
})

test.each([
  ['31 天', { p_start: '2027-02-01', p_end: '2027-03-03' }],
  ['結束早於開始', { p_start: '2027-02-10', p_end: '2027-02-09' }],
  ['名稱空白', { p_name: '  ' }],
  ['名稱 41 字', { p_name: '字'.repeat(41) }],
  ['11 位成員', { p_others: Array.from({ length: 10 }, (_, i) => `家人${i}`) }],
])('拒絕 %s', async (_, change) => {
  const ok = { p_name: 'x', p_start: '2027-02-01', p_end: '2027-03-02', p_tz: 'Asia/Taipei', p_my_name: '甲', p_others: [] }
  const u = await newUser()
  expect((await u.rpc('create_trip', { ...ok, ...change })).error?.message).toMatch(/^(invalid_input|trip_full)$/)
  expect((await u.rpc('my_trips')).data).toEqual([])
})
