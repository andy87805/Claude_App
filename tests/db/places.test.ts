import type { SupabaseClient } from '@supabase/supabase-js'
import type { Op, Snapshot, Stop } from '@/lib/types'
import { anon, call, enter, join, newTrip, newUser } from './helpers'

const read = (u: SupabaseClient, trip: string) => call<Snapshot>(u, 'get_trip', { p_trip: trip })
const send = (u: SupabaseClient, trip: string, op: Op) => call<number>(u, 'apply_op', { p_trip: trip, p_id: crypto.randomUUID(), p_op: op })
const place = (u: SupabaseClient, trip: string, stop: Stop, at: [number | null, number | null], pinned = false, name = stop.name) =>
  call<boolean>(u, 'place_stop', { p_trip: trip, p_stop: stop.id, p_name: name, p_lat: at[0], p_lon: at[1], p_pinned: pinned })

async function start() {
  const [a, b, guest] = [await newUser(), await newUser(), await newUser()]
  const { tripId, inviteCode, password } = await newTrip(a, ['乙'])
  await enter(b, password, '乙')
  await join(guest, inviteCode, { name: '朋友' })
  const id = crypto.randomUUID()
  const day = (await read(a, tripId)).days[0]!.id
  await send(a, tripId, { t: 'stop.add', stop: { id, dayId: day, rank: 'a0', name: '安平古堡', placeId: null, stayMin: 60, fixedMin: null, sticker: 'historic', note: '' } })
  const spot = async (u = a) => {
    const { lat, lon, pinned } = (await read(u, tripId)).stops[0]!
    return [lat, lon, pinned]
  }
  return { a, b, guest, tripId, stop: (await read(a, tripId)).stops[0]!, spot }
}

test('查到的位置大家共用：只存第一次的，不列在最近修改', async () => {
  const { a, b, guest, tripId, stop, spot } = await start()
  expect(await spot()).toEqual([null, null, false])
  const before = await read(a, tripId)
  expect(await place(b, tripId, stop, [23.0016, 120.1606])).toBe(true)
  expect(await place(a, tripId, stop, [25, 121])).toBe(false)
  expect(await spot(guest)).toEqual([23.0016, 120.1606, false])
  const after = await read(a, tripId)
  expect(after.trip.rev).toBe(before.trip.rev + 1)
  expect(after.changes).toEqual(before.changes)
})

test('自己標的會蓋掉查到的，之後不會被查到的蓋掉；客人也能標', async () => {
  const { a, guest, tripId, stop, spot } = await start()
  await place(a, tripId, stop, [23, 120])
  expect(await place(guest, tripId, stop, [24, 121], true)).toBe(true)
  expect(await place(a, tripId, stop, [23, 120])).toBe(false)
  expect(await spot()).toEqual([24, 121, true])
})

test('改名後位置清掉重找；改備註、換順序、刪除再復原都留著；查的時候名稱已經不同就不存', async () => {
  const { a, tripId, stop, spot } = await start()
  await place(a, tripId, stop, [23, 120], true)
  await send(a, tripId, { t: 'stop.update', id: stop.id, patch: { note: '帶傘', name: stop.name } })
  await send(a, tripId, { t: 'stop.move', id: stop.id, dayId: stop.dayId, rank: 'b0' })
  await send(a, tripId, { t: 'stop.remove', id: stop.id })
  expect(await place(a, tripId, stop, [1, 1], true)).toBe(false)
  await send(a, tripId, { t: 'stop.restore', id: stop.id })
  expect(await spot()).toEqual([23, 120, true])
  await send(a, tripId, { t: 'stop.update', id: stop.id, patch: { name: '赤崁樓' } })
  expect(await spot()).toEqual([null, null, false])
  expect(await place(a, tripId, stop, [23, 120])).toBe(false)
  expect(await place(a, tripId, stop, [22.99, 120.2], false, '赤崁樓')).toBe(true)
})

test('不在旅程裡的人不能標；座標不合理會被拒絕', async () => {
  const { a, tripId, stop, spot } = await start()
  await expect(place(await newUser(), tripId, stop, [23, 120])).rejects.toThrow('not_member')
  await expect(place(anon(), tripId, stop, [23, 120])).rejects.toThrow(/permission denied/)
  for (const at of [[91, 0], [0, 181], [null, 1], [1, null]] as [number | null, number | null][]) {
    await expect(place(a, tripId, stop, at)).rejects.toThrow('invalid_input')
  }
  const other = await start()
  expect(await place(a, tripId, other.stop, [23, 120], true)).toBe(false)
  expect(await spot()).toEqual([null, null, false])
})

test('加地點時就選好位置：一次存好，不會被查到的蓋掉；復原再加回來也還在', async () => {
  const { a, b, guest, tripId, stop } = await start()
  const add = (at: unknown, id = crypto.randomUUID()) =>
    send(a, tripId, { t: 'stop.add', stop: { id, dayId: stop.dayId, rank: 'b0', name: 'Xpark', placeId: null, stayMin: 60, fixedMin: null, sticker: 'aquarium', note: '' }, at } as Op).then(() => id)
  const id = await add({ lat: 25.0172, lon: 121.2141, pinned: false })
  const mine = async (u = a) => (await read(u, tripId)).stops.find((s) => s.id === id)!
  expect(await mine(guest)).toMatchObject({ name: 'Xpark', lat: 25.0172, lon: 121.2141, pinned: false })
  expect(await place(b, tripId, await mine(), [24.8, 121])).toBe(false)
  // 重新挑一個：蓋掉舊的，但還是用名稱開 Google 地圖
  expect(await call<boolean>(b, 'place_stop', { p_trip: tripId, p_stop: id, p_name: 'Xpark', p_lat: 25.1, p_lon: 121.3, p_pinned: false, p_replace: true })).toBe(true)
  expect(await mine()).toMatchObject({ lat: 25.1, lon: 121.3, pinned: false })
  const added = (await read(a, tripId)).changes[0]!
  await call(a, 'undo_change', { p_trip: tripId, p_change: added.id, p_id: crypto.randomUUID(), p_force: false })
  await call(a, 'undo_change', { p_trip: tripId, p_change: (await read(a, tripId)).changes[0]!.id, p_id: crypto.randomUUID(), p_force: false })
  expect(await mine()).toMatchObject({ deleted: false, lat: 25.1, lon: 121.3 })
  for (const at of [{ lat: 91, lon: 0, pinned: false }, { lat: 1, pinned: false }, { lat: '1', lon: 1, pinned: false }, { lat: 1, lon: 1 }, { lat: 1, lon: 1, pinned: false, x: 1 }, 'x']) {
    await expect(add(at)).rejects.toThrow('invalid_input')
  }
  expect((await read(a, tripId)).stops).toHaveLength(2)
})
