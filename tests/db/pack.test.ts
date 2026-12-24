import type { SupabaseClient } from '@supabase/supabase-js'
import type { Op, PackItem, Snapshot } from '@/lib/types'
import { anon, call, join, newTrip, newUser } from './helpers'

const FIRST = ['證件', '充電器', '換洗衣物']
const read = (u: SupabaseClient, trip: string) => call<Snapshot>(u, 'get_trip', { p_trip: trip })
const send = (u: SupabaseClient, trip: string, op: Op, id = crypto.randomUUID()) => call<number>(u, 'apply_op', { p_trip: trip, p_id: id, p_op: op })
const mine = (s: Snapshot): PackItem[] => s.packs!.filter((p) => p.memberId === s.me)

async function pair() {
  const [a, b] = [await newUser(), await newUser()]
  const { tripId, inviteCode } = await newTrip(a, ['乙'])
  const yi = (await read(a, tripId)).members[1]!
  await join(b, inviteCode, { member: yi.id })
  return { a, b, tripId, inviteCode }
}

test('每個成員的清單一開始都有三樣，包含用連結加入的新人', async () => {
  const { a, tripId, inviteCode } = await pair()
  await join(await newUser(), inviteCode, { name: '丙' })
  const s = await read(a, tripId)
  expect(s.members.map((m) => m.name)).toEqual(['甲', '乙', '丙'])
  for (const m of s.members) {
    const list = s.packs!.filter((p) => p.memberId === m.id)
    expect(list.map((p) => [p.name, p.done])).toEqual(FIRST.map((n) => [n, false]))
  }
})

test('自己可以加、勾、刪；不會出現在最近修改', async () => {
  const { a, tripId } = await pair()
  const before = await read(a, tripId)
  const id = crypto.randomUUID()
  await send(a, tripId, { t: 'pack.add', id, name: ' 泳鏡 ' })
  await send(a, tripId, { t: 'pack.set', id, done: true })
  await send(a, tripId, { t: 'pack.remove', id: mine(before)[0]!.id })
  const after = await read(a, tripId)
  expect(mine(after).map((p) => [p.name, p.done])).toEqual([['充電器', false], ['換洗衣物', false], ['泳鏡', true]])
  expect(after.trip.rev).toBe(before.trip.rev + 3)
  expect(after.changes).toEqual(before.changes)
})

test('家人的清單看得到、改不了，直接寫資料庫也一樣', async () => {
  const { a, b, tripId } = await pair()
  const s = await read(a, tripId)
  const item = mine(s)[0]!
  await expect(send(b, tripId, { t: 'pack.set', id: item.id, done: true })).rejects.toThrow('not_yours')
  await expect(send(b, tripId, { t: 'pack.remove', id: item.id })).rejects.toThrow('not_yours')
  expect((await b.from('pack_items').select('id').eq('member_id', s.me)).data).toHaveLength(3)
  const tries = [
    b.from('pack_items').update({ done: true }).eq('id', item.id),
    b.from('pack_items').delete().eq('id', item.id),
    b.from('pack_items').insert({ trip_id: tripId, member_id: s.me, name: 'x' }),
  ]
  for (const r of await Promise.all(tries)) expect(r.error?.code).toBe('42501')
  expect(mine(await read(a, tripId))).toEqual(mine(s))

  const x = await newUser()
  await expect(send(x, tripId, { t: 'pack.set', id: item.id, done: true })).rejects.toThrow('not_member')
  expect((await x.from('pack_items').select('*')).data).toEqual([])
})

test('別趟旅程的物品，用這趟旅程的身分也動不了', async () => {
  const { a, tripId } = await pair()
  const other = await newTrip(a)
  const item = mine(await read(a, other.tripId))[0]!
  await expect(send(a, tripId, { t: 'pack.remove', id: item.id })).rejects.toThrow('gone')
  expect(mine(await read(a, other.tripId))).toHaveLength(3)
})

test('同一個操作重送只算一次', async () => {
  const { a, tripId } = await pair()
  const [id, sendId] = [crypto.randomUUID(), crypto.randomUUID()]
  const revs = [1, 2].map(() => send(a, tripId, { t: 'pack.add', id, name: '帽子' }, sendId))
  const [r1, r2] = await Promise.all(revs)
  expect(r1).toBe(r2)
  expect(mine(await read(a, tripId))).toHaveLength(4)
})

test('兩支手機同時加同一樣，只留一樣；家人可以有同名的', async () => {
  const { a, b, tripId } = await pair()
  const add = (c: typeof a, name: string) => send(c, tripId, { t: 'pack.add', id: crypto.randomUUID(), name })
  await Promise.all([add(a, '雨傘'), add(a, ' 雨傘 '), add(b, '雨傘')])
  const s = await read(a, tripId)
  expect(s.packs!.filter((p) => p.name === '雨傘').map((p) => p.memberId).sort()).toEqual([s.me, (await read(b, tripId)).me].sort())
})

test('打包的操作不能復原', async () => {
  const { a, tripId } = await pair()
  const sendId = crypto.randomUUID()
  await send(a, tripId, { t: 'pack.add', id: crypto.randomUUID(), name: '帽子' }, sendId)
  await expect(call(a, 'undo_change', { p_trip: tripId, p_change: sendId, p_id: crypto.randomUUID(), p_force: true })).rejects.toThrow('invalid_input')
})

test.each(['  ', '字'.repeat(41)])('拒絕名稱「%s」', async (name) => {
  const { a, tripId } = await pair()
  await expect(send(a, tripId, { t: 'pack.add', id: crypto.randomUUID(), name })).rejects.toThrow('invalid_input')
})

test('最多 100 樣；勾已經刪掉的會說不見了', async () => {
  const { a, tripId } = await pair()
  for (let i = 3; i < 100; i++) await send(a, tripId, { t: 'pack.add', id: crypto.randomUUID(), name: `物品${i}` })
  await expect(send(a, tripId, { t: 'pack.add', id: crypto.randomUUID(), name: '第 101 樣' })).rejects.toThrow('invalid_input')
  const { id } = mine(await read(a, tripId))[0]!
  await send(a, tripId, { t: 'pack.remove', id })
  await expect(send(a, tripId, { t: 'pack.set', id, done: true })).rejects.toThrow('gone')
})

test('蓋章會同步，可以復原', async () => {
  const { a, b, tripId } = await pair()
  const s = await read(a, tripId)
  const id = crypto.randomUUID()
  await send(a, tripId, { t: 'stop.add', stop: { id, dayId: s.days[0]!.id, rank: 'a0', name: '安平古堡', placeId: null, stayMin: 60, fixedMin: null, sticker: 'historic', note: '' } })
  expect((await read(b, tripId)).stops[0]).toMatchObject({ stamped: false })
  const change = crypto.randomUUID()
  await send(b, tripId, { t: 'stop.update', id, patch: { stamped: true } }, change)
  expect((await read(a, tripId)).stops[0]).toMatchObject({ stamped: true, name: '安平古堡' })
  await call(a, 'undo_change', { p_trip: tripId, p_change: change, p_id: crypto.randomUUID(), p_force: false })
  expect((await read(a, tripId)).stops[0]).toMatchObject({ stamped: false })
  await expect(call(a, 'apply_op', { p_trip: tripId, p_id: crypto.randomUUID(), p_op: { t: 'stop.update', id, patch: { stamped: 'x' } } })).rejects.toThrow('invalid_input')
})

test('排程不用登入就能叫醒資料庫，但叫不動別的', async () => {
  const x = anon()
  expect(await x.rpc('awake')).toMatchObject({ error: null, data: null })
  expect((await x.rpc('my_trips')).error?.code).toBe('42501')
  expect((await x.from('trips').select('id')).error?.code).toBe('42501')
})
