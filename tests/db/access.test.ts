import type { Day, Member } from '@/lib/types'
import { anon, call, create, join, newTrip, newUser } from './helpers'
import { sql } from './sql'

test('建立旅程後，每一天和成員都在', async () => {
  const a = await newUser()
  const { tripId, inviteCode } = await newTrip(a, ['乙', '丙'])
  const { data } = await a.rpc('get_trip', { p_trip: tripId })
  expect(data.trip).toMatchObject({ name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-12', tz: 'Asia/Taipei' })
  expect(data.days.map((d: Day) => d.date)).toEqual(['2027-02-10', '2027-02-11', '2027-02-12'])
  expect(data.days[0]).toMatchObject({ startMin: 540, mode: 'drive' })
  expect(data.members.map((m: Member) => [m.name, m.guest])).toEqual([['甲', false], ['乙', false], ['丙', false]])
  expect(data.me).toBe(data.members[0].id)
  expect(data.family).toBe(true)
  expect(inviteCode).toMatch(/^[0-9a-f]{32}$/)
})

const TABLES = ['trips', 'members', 'days', 'stops', 'legs', 'changes', 'pack_items', 'member_avatars', 'member_sessions', 'invites', 'families', 'people', 'family_sessions']

test('外人讀不到任何資料', async () => {
  const { tripId } = await newTrip(await newUser())
  const x = await newUser()
  expect((await x.rpc('get_trip', { p_trip: tripId })).error?.message).toBe('not_member')
  for (const t of TABLES) expect((await x.from(t).select('*')).data ?? [], t).toEqual([])
})

test('家人也讀不到密碼雜湊、登入紀錄和別人的身分；管理用的函式不能呼叫', async () => {
  const a = await newUser()
  await newTrip(a)
  expect((await a.from('members').select('*')).data).toHaveLength(1)
  for (const t of ['invites', 'families', 'people', 'family_sessions', 'member_sessions'])
    expect((await a.from(t).select('*')).error?.code, t).toBe('42501')
  expect((await a.schema('private').from('login_salt').select('*')).data).toBeNull()
  expect(sql(`select string_agg(p.oid::regprocedure::text, ',') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname <> 'in_topic'
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`)).toBe('')
  expect(sql(`select string_agg(c.relname, ',') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'select')`)).toBe('')
})

test('沒登入的人什麼函式都不能用', async () => {
  for (const [fn, args] of [['enter_family', { p_password: 'x' }], ['family_home', {}], ['get_faces', { p_ids: [] }], ['my_trips', {}]] as const)
    expect((await anon().rpc(fn, args)).error?.code, fn).toBe('42501')
})

test('成員也不能繞過函式直接寫入', async () => {
  const a = await newUser()
  const { tripId } = await newTrip(a)
  const r = await a.from('trips').update({ name: '被改了' }).eq('id', tripId)
  expect(r.error?.code).toBe('42501')
  expect((await a.rpc('get_trip', { p_trip: tripId })).data.trip.name).toBe('測試旅程')
})

test('客人只看得到被邀請的那一趟', async () => {
  const a = await newUser()
  const { tripId, people, inviteCode } = await newTrip(a, ['乙'])
  const secret = await create(a, Object.values(people), { p_name: '不給看' })
  const g = await newUser()
  await join(g, inviteCode, { name: '朋友' })
  expect(await call(g, 'my_trips', {})).toEqual([{ id: tripId, name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-12', tz: 'Asia/Taipei', place: '', country: '' }])
  await expect(call(g, 'get_trip', { p_trip: secret })).rejects.toThrow('not_member')
  expect((await g.from('trips').select('id')).data).toEqual([{ id: tripId }])
  const s = await call(g, 'get_trip', { p_trip: tripId })
  expect([s.family, s.away]).toEqual([false, []])
  expect(await call(g, 'family_home', {})).toBeNull()
  await expect(create(g, Object.values(people))).rejects.toThrow('not_family')
})

test.each([
  ['31 天', { p_start: '2027-02-01', p_end: '2027-03-03' }],
  ['結束早於開始', { p_start: '2027-02-10', p_end: '2027-02-09' }],
  ['名稱空白', { p_name: '  ' }],
  ['名稱 41 字', { p_name: '字'.repeat(41) }],
  ['時區不存在', { p_tz: 'Asia/Nowhere' }],
])('拒絕 %s', async (_, change) => {
  const u = await newUser()
  const { people, tripId } = await newTrip(u)
  await expect(create(u, Object.values(people), change)).rejects.toThrow('invalid_input')
  expect((await u.rpc('my_trips')).data).toMatchObject([{ id: tripId }])
})
