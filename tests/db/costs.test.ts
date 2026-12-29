import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { applyOp } from '@/lib/ops'
import type { Snapshot } from '@/lib/types'
import { call, enter, join, newTrip, newUser } from './helpers'
import { quote, sql } from './sql'

async function setup() {
  const [a, b, guest] = await Promise.all([newUser(), newUser(), newUser()])
  const { tripId, password, inviteCode } = await newTrip(a, ['乙', '丙'])
  await enter(b, password, '乙')
  await join(guest, inviteCode, { name: '客人' })
  const get = (u: SupabaseClient = a) => call<Snapshot>(u, 'get_trip', { p_trip: tripId })
  const send = (op: unknown, u: SupabaseClient = a, id: string = randomUUID()) => call<number>(u, 'apply_op', { p_trip: tripId, p_id: id, p_op: op })
  const s = await get()
  const id = Object.fromEntries(s.members.map((m) => [m.name, m.id])) as Record<'甲' | '乙' | '丙' | '客人', string>
  const make = (more: object = {}) => ({ t: 'cost.add' as const, id: randomUUID(), name: '居酒屋', amount: 18500, currency: 'JPY' as const, rate: 0.2038, payer: id.甲, split: [id.甲, id.乙], date: '2027-02-10', repay: false, ...more })
  return { a, b, guest, tripId, get, send, id, make }
}

test('家人和客人都能記、都看得到；不列在最近修改；前端算出來的一樣', async () => {
  const { guest, get, send, id, make } = await setup()
  const before = await get()
  const [c, g] = [make({ name: ' 居酒屋 ' }), make({ name: '門票', currency: 'TWD', rate: 1, amount: 12.5, payer: id.客人, split: [id.客人], date: null })]
  await send(c)
  await send(g, guest)
  const s = await get()
  const { t: _, ...fields } = c
  expect(s.costs![0]).toEqual({ ...fields, name: '居酒屋', memberId: id.甲 })
  expect(s.costs![1]).toMatchObject({ name: '門票', amount: 12.5, date: null, memberId: id.客人 })
  expect((await get(guest)).costs).toEqual(s.costs)
  expect(applyOp(before, { ...c, name: '居酒屋' }).costs).toEqual(s.costs!.slice(0, 1))
  expect(s.changes).toEqual([])
})

test('改和刪：記的人或家人；客人不能動別人的；重送只算一次', async () => {
  const { a, b, guest, get, send, id, make } = await setup()
  const [c, g] = [make(), make({ name: '門票' })]
  const op = randomUUID()
  expect(await send(c, a, op)).toBe(await send(c, a, op))
  await send(g, guest)
  await expect(send({ ...c, t: 'cost.edit', amount: 1 }, guest)).rejects.toThrow('not_yours')
  await expect(send({ t: 'cost.remove', id: c.id }, guest)).rejects.toThrow('not_yours')
  await send({ ...g, t: 'cost.edit', amount: 20 }, guest)
  await send({ ...c, t: 'cost.edit', amount: 99, split: [id.丙] }, b)
  expect((await get()).costs).toMatchObject([{ amount: 99, split: [id.丙], memberId: id.甲 }, { amount: 20, memberId: id.客人 }])
  await send({ t: 'cost.remove', id: g.id }, b)
  await send({ t: 'cost.remove', id: c.id })
  expect((await get()).costs).toEqual([])
  await expect(send({ t: 'cost.remove', id: c.id })).rejects.toThrow('gone')
  await expect(send({ ...c, t: 'cost.edit' })).rejects.toThrow('gone')
})

test('不合理的內容不接受', async () => {
  const { get, send, id, make } = await setup()
  const other = await setup()
  const bad = [
    { name: ' ' }, { name: 'x'.repeat(41) }, { amount: 0 }, { amount: -1 }, { amount: '5' }, { amount: 1e13 }, { amount: null },
    { rate: 0 }, { rate: 1e9 }, { rate: null }, { currency: 'XXX' }, { currency: 'TWD', rate: 2 }, { date: '2027-02-30' }, { date: 5 },
    { payer: other.id.甲 }, { payer: null }, { split: [] }, { split: [other.id.甲] }, { split: [id.甲, id.甲] }, { split: 'x' }, { split: ['x'] }, { split: null },
    { repay: true }, { repay: true, split: [id.甲] }, { repay: null }, { id: null }, { id: 'x' },
  ]
  for (const more of bad) await expect(send(make(more)), JSON.stringify(more)).rejects.toThrow('invalid_input')
  await expect(send({ t: 'cost.x', id: randomUUID() })).rejects.toThrow('invalid_input')
  await send(make({ repay: true, split: [id.乙] }))
  const theirs = other.make()
  await other.send(theirs)
  await expect(send({ ...theirs, t: 'cost.edit', payer: id.甲, split: [id.甲] })).rejects.toThrow('gone')
  await expect(send({ ...make(), id: theirs.id })).rejects.toThrow('invalid_input')
  expect((await get()).costs).toHaveLength(1)
})

test('出現在帳上的人，沒去或被移除後名字還在；其他沒去的人客人看不到', async () => {
  const { a, guest, tripId, get, send, id, make } = await setup()
  await send(make({ payer: id.乙, split: [id.甲, id.客人] }))
  await call(a, 'set_going', { p_trip: tripId, p_member: id.乙, p_going: false })
  await call(a, 'set_going', { p_trip: tripId, p_member: id.丙, p_going: false })
  expect((await get(guest)).others!.map((m) => m.name)).toEqual(['乙'])
  expect((await get()).others).toEqual([])
  await call(a, 'remove_member', { p_trip: tripId, p_member: id.客人 })
  expect((await get()).others!.map((m) => m.name)).toEqual(['客人'])
})

test('每日備份包含帳目；以前沒有帳目的備份放回去，不會動到帳', async () => {
  const { tripId, get, send, make } = await setup()
  await send(make())
  sql('select private.daily()')
  const good = (await get()).costs
  await send(make({ name: '後來的' }))
  const put = () => sql(`select private.restore_backup((now() at time zone 'Asia/Taipei')::date, ${quote(tripId)})`)
  put()
  expect((await get()).costs).toEqual(good)
  sql(`update private.backups set data = data - 'costs' where id = ${quote(tripId)}`)
  await send(make({ name: '後來的' }))
  put()
  expect((await get()).costs).toHaveLength(2)
})

test('分類：記得住、能改；舊版的 APP 沒給就留著原本的；亂寫的不收', async () => {
  const { get, send, make } = await setup()
  const c = make({ kind: 'food' })
  await send(c)
  expect((await get()).costs![0]!.kind).toBe('food')
  await send({ ...c, t: 'cost.edit', kind: 'fun' })
  const { kind: _, ...old } = c as typeof c & { kind: string }
  await send({ ...old, t: 'cost.edit', amount: 5 })
  expect((await get()).costs![0]).toMatchObject({ kind: 'fun', amount: 5 })
  await send(make())
  expect((await get()).costs![1]).not.toHaveProperty('kind')
  await expect(send(make({ kind: 'x' }))).rejects.toThrow('invalid_input')
})

test('不能直接讀寫資料表', async () => {
  const { a } = await setup()
  expect((await a.from('costs').select('*')).error).not.toBeNull()
  expect(sql(`select has_function_privilege('authenticated', 'private.run_cost_op(uuid, jsonb)', 'execute')`)).toBe('f')
})
