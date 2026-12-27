import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Op, Snapshot } from '@/lib/types'
import { applyOp } from '@/lib/ops'
import { call, enter, join, listen, newTrip, newUser } from './helpers'

async function setup() {
  const [a, b, guest] = await Promise.all([newUser(), newUser(), newUser()])
  const { tripId, password, inviteCode } = await newTrip(a, ['乙'])
  await enter(b, password, '乙')
  await join(guest, inviteCode, { name: '客人' })
  const get = (u: SupabaseClient = a) => call<Snapshot>(u, 'get_trip', { p_trip: tripId })
  const send = (op: unknown, u: SupabaseClient = a, id: string = randomUUID()) => call<number>(u, 'apply_op', { p_trip: tripId, p_id: id, p_op: op })
  return { a, b, guest, tripId, get, send, days: (await get()).days }
}
const AT = { lat: 36.7, lon: 138.5, pinned: false }
const wish = (name: string, at?: typeof AT): Extract<Op, { t: 'wish.add' }> => ({ t: 'wish.add', id: randomUUID(), name, ...(at && { at }) })
const plan = (w: { id: string; name: string }, dayId: string): Extract<Op, { t: 'stop.add' }> => ({
  t: 'stop.add', wish: w.id, at: AT, stop: { id: randomUUID(), dayId, rank: 'a0', name: w.name, placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '' },
})

test('家人和客人都能加、按愛心；加的人自動有愛心；不列在最近修改', async () => {
  const { a, b, guest, tripId, get, send } = await setup()
  const phone = await listen(a, tripId)
  const [w, g] = [wish('  淺草寺 ', AT), wish('動物園')]
  await send(w)
  const rev = await send(g, guest)
  await vi.waitFor(() => expect(phone.got.map((x) => x.rev)).toContain(rev), 5000)
  await phone.close()
  await send({ t: 'wish.like', id: w.id, on: true }, b)
  await send({ t: 'wish.like', id: w.id, on: true }, b) // 按兩次還是一顆
  await send({ t: 'wish.like', id: w.id, on: true }, guest)
  await send({ t: 'wish.like', id: g.id, on: false }, guest)
  const [s, me, other, visitor] = [await get(), (await get()).me, (await get(b)).me, (await get(guest)).me]
  expect(s.wishes).toEqual([
    { id: w.id, name: '淺草寺', memberId: me, ...AT, stopId: null, likes: [me, other, visitor] },
    { id: g.id, name: '動物園', memberId: visitor, lat: null, lon: null, pinned: false, stopId: null, likes: [] },
  ])
  expect(s.changes).toEqual([])
})

test('排進某一天：清單記得是哪個地點，復原後又可以再排；前端算出來的一樣', async () => {
  const { get, send, days, a, tripId } = await setup()
  const w = wish('地獄谷', AT)
  await send(w)
  const before = await get()
  const add = plan(w, days[1]!.id)
  await send(add)
  const s = await get()
  expect(s.stops[0]).toMatchObject({ name: '地獄谷', dayId: days[1]!.id, lat: AT.lat, lon: AT.lon })
  expect(s.wishes![0]!.stopId).toBe(add.stop.id)
  expect(applyOp(before, add).wishes).toEqual(s.wishes)
  await expect(send(plan(w, days[0]!.id))).rejects.toThrow('gone') // 已經排好了
  expect((await get()).stops).toHaveLength(1)
  await call(a, 'undo_change', { p_trip: tripId, p_change: s.changes[0]!.id, p_id: randomUUID(), p_force: false })
  const again = plan(w, days[0]!.id)
  await send(again)
  expect((await get()).wishes![0]!.stopId).toBe(again.stop.id)
})

test('拿掉：自己加的或家人；客人不能拿掉別人的', async () => {
  const { get, send, guest, b } = await setup()
  const [w, g] = [wish('甲想去'), wish('客人想去')]
  await send(w)
  await send(g, guest)
  await expect(send({ t: 'wish.remove', id: w.id }, guest)).rejects.toThrow('not_yours')
  await send({ t: 'wish.remove', id: g.id }, guest)
  await send({ t: 'wish.remove', id: w.id }, b)
  expect((await get()).wishes).toEqual([])
  await expect(send({ t: 'wish.like', id: w.id, on: true })).rejects.toThrow('gone')
})

test('重送只加一次；不合理的內容不接受；別趟旅程的碰不到', async () => {
  const { get, send, a, days } = await setup()
  const [w, id] = [wish('淺草寺'), randomUUID()]
  expect(await send(w, a, id)).toBe(await send(w, a, id))
  const s = await get()
  const other = await setup()
  const theirs = wish('別人的')
  await other.send(theirs)
  for (const op of [
    { ...wish('x'), name: '  ' }, { ...wish('x'), name: 'x'.repeat(41) }, { ...wish('x'), id: 'abc' }, { ...wish('x'), id: w.id },
    wish('x', { ...AT, lat: 91 }), { ...wish('x'), at: { lat: 1 } }, { ...wish('x'), at: { ...AT, more: 1 } }, { t: 'wish.like', id: w.id }, { t: 'wish.fly', id: w.id },
  ]) await expect(send(op), JSON.stringify(op)).rejects.toThrow('invalid_input')
  for (const op of [{ t: 'wish.like', id: theirs.id, on: true }, { t: 'wish.remove', id: theirs.id }, plan(theirs, days[0]!.id)])
    await expect(send(op), JSON.stringify(op)).rejects.toThrow('gone')
  expect(await get()).toEqual(s)
  await expect(send(wish('外人'), await newUser())).rejects.toThrow('not_member')
  for (const t of ['wishes', 'wish_likes']) expect((await a.from(t).select('*')).data ?? []).toEqual([])
})
