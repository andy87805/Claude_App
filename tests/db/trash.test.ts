import type { Snapshot } from '@/lib/types'
import { call, create, enter, join, listen, newTrip, newUser } from './helpers'
import { quote, sql } from './sql'

async function setup() {
  const [a, b, guest] = await Promise.all([newUser(), newUser(), newUser()])
  const made = await newTrip(a, ['乙'])
  await enter(b, made.password, '乙')
  await join(guest, made.inviteCode, { name: '客人' })
  return { a, b, guest, ...made }
}
const names = async (u: Parameters<typeof call>[0], fn: string) => (await call<{ name: string }[]>(u, fn, {})).map((t) => t.name)

test('刪掉的旅程誰都看不到，開著的手機會收到通知；家人救回後全部回來', async () => {
  const { a, b, guest, tripId, inviteCode } = await setup()
  const dayId = (await call<Snapshot>(a, 'get_trip', { p_trip: tripId })).days[0]!.id
  await call(a, 'apply_op', { p_trip: tripId, p_id: crypto.randomUUID(), p_op: { t: 'stop.add', stop: { id: crypto.randomUUID(), dayId, rank: 'a0', name: '安平古堡', placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '' } } })
  const before = await call<Snapshot>(a, 'get_trip', { p_trip: tripId })
  const phone = await listen(b, tripId)
  await call(a, 'delete_trip', { p_trip: tripId })
  await vi.waitFor(() => expect(phone.got).toHaveLength(1), 5000)
  await phone.close()

  // 被拒絕要等好幾秒，三個人一起試
  await Promise.all([a, b, guest].map(async (u) => {
    expect(await names(u, 'my_trips')).toEqual([])
    await expect(call(u, 'get_trip', { p_trip: tripId })).rejects.toThrow('not_member')
    await expect(call(u, 'apply_op', { p_trip: tripId, p_id: crypto.randomUUID(), p_op: { t: 'trip.update', patch: { name: 'x' } } })).rejects.toThrow('not_member')
    expect((await listen(u, tripId)).status).toBe('CHANNEL_ERROR')
    await u.removeAllChannels()
    for (const t of ['trips', 'stops', 'days']) expect((await u.from(t).select('*')).data).toEqual([])
  }))
  await expect(call(await newUser(), 'peek_invite', { p_code: inviteCode })).rejects.toThrow('invite_invalid')

  const [t] = await call(b, 'trashed_trips', {})
  expect(t).toEqual({ id: tripId, name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-12', tz: 'Asia/Taipei', place: '', country: '', daysLeft: 30 })
  await call(b, 'restore_trip', { p_trip: tripId })
  await call(b, 'restore_trip', { p_trip: tripId }) // 兩個人同時按
  expect(await names(b, 'trashed_trips')).toEqual([])
  const after = await call<Snapshot>(a, 'get_trip', { p_trip: tripId })
  expect({ ...after, trip: { ...after.trip, rev: 0 } }).toEqual({ ...before, trip: { ...before.trip, rev: 0 } })
  expect(after.trip.rev).toBeGreaterThan(before.trip.rev)
  expect(await names(guest, 'my_trips')).toEqual(['測試旅程'])
})

test('客人、別的家庭不能刪除、不能救回，也看不到最近刪除', async () => {
  const { a, guest, tripId } = await setup()
  await expect(call(guest, 'delete_trip', { p_trip: tripId })).rejects.toThrow('not_family')
  await call(a, 'delete_trip', { p_trip: tripId })
  const stranger = await newUser()
  await newTrip(stranger)
  for (const u of [guest, stranger]) {
    expect(await names(u, 'trashed_trips')).toEqual([])
    await expect(call(u, 'restore_trip', { p_trip: tripId })).rejects.toThrow('not_family')
  }
  expect(await names(a, 'trashed_trips')).toEqual(['測試旅程'])
})

test('滿 30 天真的刪除；沒刪的、還沒滿的留著', async () => {
  const { a, people, tripId } = await setup()
  const [old, live] = [await create(a, Object.values(people), { p_name: '舊的' }), await create(a, Object.values(people), { p_name: '留著' })]
  for (const id of [tripId, old]) await call(a, 'delete_trip', { p_trip: id })
  sql(`update public.trips set deleted_at = now() - interval '29 days 20 hours' where id = ${quote(tripId)}; update public.trips set deleted_at = now() - interval '30 days 1 minute' where id = ${quote(old)}`)
  expect(await call(a, 'trashed_trips', {})).toMatchObject([{ name: '測試旅程', daysLeft: 1 }])
  await expect(call(a, 'restore_trip', { p_trip: old })).rejects.toThrow('gone')
  sql('select private.daily()')
  expect(sql(`select string_agg(name, ',' order by name) from public.trips where id in (${[tripId, old, live].map(quote).join()})`).split(',').sort()).toEqual(['測試旅程', '留著'].sort())
})

test('每日備份：一趟旅程被改壞，可以放回那天的樣子', async () => {
  const { a, guest, tripId } = await setup()
  const send = (op: unknown, u = a) => call(u, 'apply_op', { p_trip: tripId, p_id: crypto.randomUUID(), p_op: op })
  const get = () => call<Snapshot>(a, 'get_trip', { p_trip: tripId })
  const [dayId] = (await get()).days.map((d) => d.id)
  const ids = [crypto.randomUUID(), crypto.randomUUID()] as const
  for (const [i, id] of ids.entries()) await send({ t: 'stop.add', at: { lat: 23, lon: 120.2, pinned: true }, stop: { id, dayId, rank: `a${i}`, name: `地點${i}`, placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '備註' } })
  await send({ t: 'leg.set', fromStop: ids[0], toStop: ids[1], mode: 'walk', minutes: 10 })
  const w = crypto.randomUUID()
  await send({ t: 'wish.add', id: w, name: '想去' }, guest)
  sql('select private.daily()')
  const good = await get()

  await send({ t: 'stop.update', id: ids[0], patch: { name: '改壞' } })
  await send({ t: 'trip.update', patch: { startDate: '2027-03-01', endDate: '2027-03-01', name: '改壞', place: '改壞' }, keep: 'order', was: { startDate: '2027-02-10', endDate: '2027-02-12' } })
  await send({ t: 'wish.remove', id: w })
  await send({ t: 'stop.add', stop: { id: crypto.randomUUID(), dayId: (await get()).days[0]!.id, rank: 'a5', name: '後來才加的', placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '' } })
  const put = () => sql(`select private.restore_backup((now() at time zone 'Asia/Taipei')::date, ${quote(tripId)})`)
  put()
  const now = await get()
  const same = ({ days, stops, legs, wishes, members, packs, trip: { rev: _, ...trip } }: Snapshot) => ({ days, stops, legs, wishes, members, packs, trip })
  expect(same(now)).toEqual(same(good))
  expect(now.trip.rev).toBeGreaterThan(good.trip.rev)

  sql(`delete from public.trips where id = ${quote(tripId)}`) // 連整趟都不見了
  put()
  expect(same(await get())).toEqual(same(good))
})

test('備份一天一份，留 14 天；一般人讀不到；排程有設好', async () => {
  const { a, tripId } = await setup()
  sql('select private.daily(); select private.daily()')
  sql(`insert into private.backups (day, id, kind, data) select day - n, id, kind, data from private.backups, unnest(array[13, 14]) n where id = ${quote(tripId)} and day = (now() at time zone 'Asia/Taipei')::date`)
  sql('select private.daily()')
  expect(sql(`select count(*) from private.backups where id = ${quote(tripId)}`)).toBe('2')
  expect(sql(`select count(*) from private.backups b, public.trips t where t.id = ${quote(tripId)} and b.id = t.family_id and b.kind = 'family' and jsonb_array_length(b.data -> 'people') = 2`)).toBe('1')
  expect(sql(`select schedule || ' ' || command from cron.job where jobname = 'family-trip-daily'`)).toBe('17 19 * * * select private.daily()')
  for (const fn of ['daily', 'restore_backup']) await expect(call(a, fn, {})).rejects.toThrow()
  expect(sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and (has_function_privilege('anon', p.oid, 'execute') and p.proname in ('daily', 'restore_backup', 'save_backups', 'run_wish_op'))`)).toBe('0')
  expect(sql(`select has_table_privilege('authenticated', 'private.backups', 'select')`)).toBe('f')
})
