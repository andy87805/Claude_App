import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { applyOp, dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import type { Op, Snapshot } from '@/lib/types'
import { call, join, listen, newTrip, newUser } from './helpers'

async function setup() {
  const [a, b] = [await newUser(), await newUser()]
  const { tripId, inviteCode } = await newTrip(a)
  await join(b, inviteCode, { name: '乙' })
  const get = (u: SupabaseClient = a) => call<Snapshot>(u, 'get_trip', { p_trip: tripId })
  const send = (op: unknown, u: SupabaseClient = a, id = randomUUID() as string) =>
    call<number>(u, 'apply_op', { p_trip: tripId, p_id: id, p_op: op })
  const undo = (change: string, force = false, u: SupabaseClient = a) =>
    call<number>(u, 'undo_change', { p_trip: tripId, p_change: change, p_id: randomUUID(), p_force: force })
  const s = await get()
  return { a, b, tripId, get, send, undo, day1: s.days[0]!.id, day2: s.days[1]!.id }
}

const add = (dayId: string, name: string, rank: string, id = randomUUID() as string): Extract<Op, { t: 'stop.add' }> => ({
  t: 'stop.add',
  stop: { id, dayId, rank, name, placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '' },
})

/** 前端與伺服器的陣列順序可以不同，內容必須相同 */
const content = (s: Snapshot) => ({
  days: s.days,
  stops: [...s.stops].sort((x, y) => (x.id < y.id ? -1 : 1)),
  legs: [...s.legs].sort((x, y) => (x.fromStop + x.toStop < y.fromStop + y.toStop ? -1 : 1)),
})
const names = (s: Snapshot, dayId: string) => dayStops(s, dayId).map((x) => x.name)

test('同一操作送兩次只生效一次', async () => {
  const { get, send, a, day1 } = await setup()
  const id = randomUUID()
  const op = add(day1, '安平古堡', 'a0')
  const [r1, r2] = await Promise.all([send(op, a, id), send(op, a, id)])
  expect(r1).toBe(r2)
  expect(await send(op, a, id)).toBe(r1)
  const s = await get()
  expect(s.stops).toHaveLength(1)
  expect(s.changes).toHaveLength(1)
  expect(s.trip.rev).toBe(r1)
})

test('前端與伺服器結果一致', async () => {
  const { get, send, day1, day2 } = await setup()
  const [x, y] = [add(day1, '安平古堡', 'a0'), add(day1, '赤崁樓', 'a1')]
  const ops: Op[] = [
    x,
    y,
    { t: 'stop.update', id: x.stop.id, patch: { name: '安平樹屋', placeId: 'ChIJ_x', stayMin: 0, fixedMin: 0, sticker: 'historic', note: '帶傘\n第二行' } },
    { t: 'stop.update', id: x.stop.id, patch: { placeId: null, fixedMin: null } },
    { t: 'leg.set', fromStop: x.stop.id, toStop: y.stop.id, mode: 'transit', minutes: 25 },
    { t: 'leg.set', fromStop: x.stop.id, toStop: y.stop.id, mode: 'walk', minutes: null },
    { t: 'stop.move', id: y.stop.id, dayId: day2, rank: 'Zz' },
    { t: 'stop.remove', id: x.stop.id },
    { t: 'stop.restore', id: x.stop.id },
    { t: 'day.update', id: day2, patch: { title: '老城散步', city: '台南', startMin: 570, mode: 'transit' } },
  ]
  let mine = await get()
  for (const op of ops) {
    mine = applyOp(mine, op)
    await send(op)
    expect(content(await get()), op.t).toEqual(content(mine))
  }
})

test('紀錄分得出換順序和移到別天', async () => {
  const { get, send, day1, day2 } = await setup()
  const x = add(day1, '安平古堡', 'a0')
  await send(x)
  await send({ t: 'stop.move', id: x.stop.id, dayId: day1, rank: 'a5' })
  await send({ t: 'stop.move', id: x.stop.id, dayId: day2, rank: 'a5' })
  expect((await get()).changes.map((c) => c.sameDay)).toEqual([false, true, false])
})

test('同一個人連續打同一格，合併成一筆，復原會回到打字前', async () => {
  const { get, send, undo, a, b, day1, day2 } = await setup()
  const x = add(day1, '安平古堡', 'a0')
  await send(x)
  const note = (text: string) => ({ t: 'stop.update', id: x.stop.id, patch: { note: text } })
  const first = randomUUID()
  const rev = await send(note('帶'), a, first)
  await send(note('帶傘'))
  await send({ t: 'day.update', id: day2, patch: { city: '台南' } }, b) // 家人改別的地方，不影響合併
  await send(note('帶傘和水'))
  expect(await send(note('帶'), a, first)).toBe(rev) // 被合併的那筆重送，仍然只算一次
  let s = await get()
  expect(s.stops[0]!.note).toBe('帶傘和水')
  expect(s.changes.map((c) => [c.op.t, c.memberName])).toEqual([['stop.update', '甲'], ['day.update', '乙'], ['stop.add', '甲']])
  await undo(s.changes[0]!.id)
  s = await get()
  expect(s.stops[0]!.note).toBe('')

  // 復原之後、換人改、改別的欄位，都要分開記
  await send(note('一'))
  await send(note('二'), b)
  await send(note('三'))
  await send({ t: 'stop.update', id: x.stop.id, patch: { stayMin: 30 } })
  await send({ t: 'stop.update', id: x.stop.id, patch: { stayMin: 90 } })
  expect((await get()).changes).toHaveLength(4 + 5)
})

test('兩人同時改不同欄位，都保留', async () => {
  const { a, b, get, send, day1 } = await setup()
  const x = add(day1, '安平古堡', 'a0')
  await send(x)
  const { id } = x.stop
  await Promise.all([
    send({ t: 'stop.update', id, patch: { note: '帶傘' } }, a),
    send({ t: 'stop.update', id, patch: { stayMin: 90 } }, b),
  ])
  expect((await get()).stops[0]).toMatchObject({ note: '帶傘', stayMin: 90 })
})

test('兩人同時移動不同地點，兩邊順序相同且沒有地點消失', async () => {
  const { a, b, get, send, day1 } = await setup()
  for (let i = 0; i < 6; i++) await send(add(day1, `第${i}站`, `a${i}`))
  for (let round = 0; round < 20; round++) {
    const list = dayStops(await get(), day1)
    const moves = [
      [a, round % 6, (round * 5) % 6],
      [b, (round + 1) % 6, (round * 3) % 6],
    ] as const
    await Promise.all(
      moves.map(([u, from, to]) => {
        const rest = list.filter((_, i) => i !== from)
        return send({ t: 'stop.move', id: list[from]!.id, dayId: day1, rank: rankAt(rest, to) }, u)
      }),
    )
    const [sa, sb] = await Promise.all([get(a), get(b)])
    expect(names(sa, day1)).toEqual(names(sb, day1))
    expect(new Set(names(sa, day1)).size).toBe(6)
  }
})

test('兩人同時插在同一處，兩個都在，順序一致', async () => {
  const { a, b, get, send, day1 } = await setup()
  await send(add(day1, '起點', 'a0'))
  await send(add(day1, '終點', 'a1'))
  const list = dayStops(await get(), day1)
  await Promise.all([send(add(day1, '甲加的', rankAt(list, 1)), a), send(add(day1, '乙加的', rankAt(list, 1)), b)])
  const order = names(await get(a), day1)
  expect(order).toEqual(names(await get(b), day1))
  expect([order[0], order[3]]).toEqual(['起點', '終點'])
  expect(order.slice(1, 3).sort()).toEqual(['乙加的', '甲加的'])
})

test('刪除優先：別人已刪除的地點改不了，但可以救回', async () => {
  const { a, b, get, send, undo, day1, day2 } = await setup()
  const x = add(day1, '安平古堡', 'a0')
  const { id } = x.stop
  await send(x)
  await send({ t: 'stop.update', id, patch: { note: '帶傘' } })
  const before = (await get()).stops[0]
  await send({ t: 'stop.remove', id }, b)
  for (const op of [
    { t: 'stop.update', id, patch: { note: '改' } },
    { t: 'stop.move', id, dayId: day2, rank: 'a5' },
    { t: 'stop.remove', id },
  ])
    await expect(send(op, a), op.t).rejects.toThrow('gone')
  const removal = (await get()).changes[0]!
  expect(removal).toMatchObject({ op: { t: 'stop.remove', id }, label: '安平古堡', memberName: '乙', undone: false })
  await undo(removal.id)
  const s = await get()
  expect(s.stops[0]).toEqual(before)
  expect(s.changes[0]).toMatchObject({ undoOf: removal.id, memberName: '甲', op: { t: 'stop.restore', id } })
  expect(s.changes[1]).toMatchObject({ id: removal.id, undone: true })
})

test('每種操作都能復原，也能再改回來', async () => {
  const { get, send, undo, day1, day2 } = await setup()
  const [x, y] = [add(day1, '安平古堡', 'a0'), add(day1, '赤崁樓', 'a1')]
  await send(x)
  await send(y)
  await send({ t: 'leg.set', fromStop: x.stop.id, toStop: y.stop.id, mode: 'transit', minutes: 25 })
  const ops: Op[] = [
    { t: 'stop.update', id: x.stop.id, patch: { stayMin: 90, fixedMin: 600 } },
    { t: 'stop.move', id: x.stop.id, dayId: day2, rank: 'a3' },
    { t: 'day.update', id: day1, patch: { city: '台南' } },
    { t: 'leg.set', fromStop: x.stop.id, toStop: y.stop.id, mode: 'walk', minutes: 9 },
    { t: 'stop.remove', id: x.stop.id },
  ]
  for (const op of ops) {
    const before = content(await get())
    await send(op)
    const after = content(await get())
    expect(after).not.toEqual(before)
    await undo((await get()).changes[0]!.id)
    expect(content(await get()), `復原 ${op.t}`).toEqual(before)
    await undo((await get()).changes[0]!.id)
    const s = await get()
    expect(content(s), `取消復原 ${op.t}`).toEqual(after)
    expect(s.changes.slice(0, 3).map((c) => c.undone)).toEqual([false, true, false])
    await undo(s.changes[0]!.id)
  }
  const added = (await get()).changes.find((c) => c.op.t === 'stop.add' && c.label === '赤崁樓')!
  await undo(added.id)
  expect(names(await get(), day1)).toEqual(['安平古堡'])
})

test('復原後來又被改過的項目要先確認', async () => {
  const { b, get, send, undo, day1 } = await setup()
  const x = add(day1, '安平古堡', 'a0')
  const { id } = x.stop
  await send(x)
  await send({ t: 'stop.update', id, patch: { stayMin: 90 } })
  const mine = (await get()).changes[0]!.id
  await send({ t: 'stop.update', id, patch: { note: '不相干的欄位' } }, b)
  await send({ t: 'stop.update', id, patch: { stayMin: 120 } }, b)
  await expect(undo(mine)).rejects.toThrow('undo_conflict')
  expect((await get()).stops[0]!.stayMin).toBe(120)
  await undo(mine, true)
  expect((await get()).stops[0]).toMatchObject({ stayMin: 60, note: '不相干的欄位' })
  await expect(undo(mine, true)).rejects.toThrow('gone')
})

test('非成員、別趟旅程的地點、未知欄位都被拒絕', async () => {
  const [one, two] = [await setup(), await setup()]
  const x = add(two.day1, '別人的', 'a0')
  await two.send(x)
  const theirs = (await two.get()).changes[0]!.id
  const y = add(one.day1, '安平古堡', 'a0')
  await one.send(y)
  const rev = (await one.get()).trip.rev
  const { id } = y.stop

  await expect(two.send({ t: 'stop.remove', id: x.stop.id }, one.a)).rejects.toThrow('not_member')
  await expect(two.undo(theirs, false, one.a)).rejects.toThrow('not_member')
  await expect(one.undo(theirs)).rejects.toThrow('invalid_input')
  const bad: unknown[] = [
    { t: 'stop.remove', id: x.stop.id },
    { t: 'stop.move', id, dayId: two.day1, rank: 'a0' },
    { t: 'stop.move', id, dayId: one.day1, rank: '' },
    { t: 'day.update', id: two.day1, patch: { city: 'x' } },
    { t: 'leg.set', fromStop: id, toStop: x.stop.id, mode: 'walk', minutes: 1 },
    { t: 'leg.set', fromStop: id, toStop: id, mode: 'walk', minutes: 1 },
    { t: 'stop.update', id, patch: { trip_id: two.tripId } },
    { t: 'stop.update', id, patch: { deleted: true } },
    { t: 'stop.update', id, patch: {} },
    { t: 'stop.update', id, patch: { name: '  ' } },
    { t: 'stop.update', id, patch: { name: '字'.repeat(41) } },
    { t: 'stop.update', id, patch: { note: '字'.repeat(501) } },
    { t: 'stop.update', id, patch: { stayMin: 1441 } },
    { t: 'stop.update', id, patch: { stayMin: -1 } },
    { t: 'stop.update', id, patch: { stayMin: null } },
    { t: 'stop.update', id, patch: { stayMin: 1.5 } },
    { t: 'stop.update', id, patch: { stayMin: 'abc' } },
    { t: 'stop.update', id, patch: { fixedMin: 1440 } },
    { t: 'day.update', id: one.day1, patch: { mode: 'fly' } },
    { t: 'day.update', id: one.day1, patch: { startMin: 1440 } },
    { t: 'day.update', id: one.day1, patch: { date: '2027-01-01' } },
    { t: 'stop.add', stop: { ...y.stop, name: '重複的編號' } },
    { t: 'stop.add', stop: { ...add(two.day1, 'x', 'a0').stop } },
    { t: 'trip.explode' },
    { t: 'stop.remove', id: 'not-a-uuid' },
    { t: 'stop.remove', id, junk: 'x'.repeat(10_000) },
    {},
    null,
  ]
  for (const op of bad) await expect(one.send(op), JSON.stringify(op)?.slice(0, 120)).rejects.toThrow('invalid_input')
  expect((await one.get()).trip.rev).toBe(rev)
})

test('修改行程後，其他成員 2 秒內收到廣播', async () => {
  const { b, tripId, send, day1 } = await setup()
  const phone = await listen(b, tripId)
  const rev = await send(add(day1, '安平古堡', 'a0'))
  await vi.waitFor(() => expect(phone.got.map((m) => m.rev)).toEqual([rev]), 2000)
  await phone.close()
})

test('紀錄只回傳最近 50 筆，新的在前', async () => {
  const { get, send, day1 } = await setup()
  const x = add(day1, '安平古堡', 'a0')
  await send(x)
  for (let i = 1; i <= 55; i++) await send({ t: 'stop.update', id: x.stop.id, patch: { stayMin: i } })
  const { changes, trip } = await get()
  expect(changes).toHaveLength(50)
  expect(changes.map((c) => c.rev)).toEqual(Array.from({ length: 50 }, (_, i) => trip.rev - i))
})
