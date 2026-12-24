import type { SupabaseClient } from '@supabase/supabase-js'
import type { Op, Photo, Snapshot } from '@/lib/types'
import { call, join, newTrip, newUser } from './helpers'

const read = (u: SupabaseClient, trip: string) => call<Snapshot>(u, 'get_trip', { p_trip: trip })
const send = (u: SupabaseClient, trip: string, op: Op, id = crypto.randomUUID()) => call<number>(u, 'apply_op', { p_trip: trip, p_id: id, p_op: op })
const photo: Photo = { src: 'https://upload.wikimedia.org/a.jpg', page: 'https://commons.wikimedia.org/wiki/File:A.jpg', by: '王小明，CC BY-SA 4.0' }

async function start() {
  const [a, guest] = [await newUser(), await newUser()]
  const { tripId, inviteCode } = await newTrip(a)
  await join(guest, inviteCode, { name: '朋友' })
  const id = crypto.randomUUID()
  await send(a, tripId, { t: 'stop.add', stop: { id, dayId: (await read(a, tripId)).days[0]!.id, rank: 'a0', name: '安平古堡', placeId: null, stayMin: 60, fixedMin: null, sticker: 'historic', note: '' } })
  return { a, guest, tripId, id, now: async (u = a) => (await read(u, tripId)).stops[0]! }
}

test('放照片、換照片、拿掉照片，全部的人都看得到；改名和改備註時照片留著', async () => {
  const { a, guest, tripId, id, now } = await start()
  expect((await now()).photo).toBeNull()
  await send(guest, tripId, { t: 'stop.update', id, patch: { photo } })
  expect((await now()).photo).toEqual(photo)
  await send(a, tripId, { t: 'stop.update', id, patch: { note: '帶傘' } })
  await send(a, tripId, { t: 'stop.update', id, patch: { name: '安平古堡（下午）' } })
  expect((await now(guest)).photo).toEqual(photo)
  await send(a, tripId, { t: 'stop.update', id, patch: { photo: null } })
  expect((await now()).photo).toBeNull()
})

test('換照片可以復原；家人之後又換過就要先確認', async () => {
  const { a, tripId, id, now } = await start()
  const undo = (change: string, force = false) => call<number>(a, 'undo_change', { p_trip: tripId, p_change: change, p_id: crypto.randomUUID(), p_force: force })
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()]
  await send(a, tripId, { t: 'stop.update', id, patch: { photo } }, first)
  await send(a, tripId, { t: 'stop.update', id, patch: { photo: { ...photo, by: '別人' } } }, second)
  await expect(undo(first)).rejects.toThrow('undo_conflict')
  await undo(second)
  expect((await now()).photo).toEqual(photo)
  await undo(first)
  expect((await now()).photo).toBeNull()
})

test.each<[string, unknown]>([
  ['不是 https 的圖', { ...photo, src: 'http://a.tw/a.jpg' }],
  ['會執行程式的連結', { ...photo, page: 'javascript:alert(1)' }],
  ['少一欄', { src: photo.src, page: photo.page }],
  ['多一欄', { ...photo, more: 'x' }],
  ['型別不對', { ...photo, by: 5 }],
  ['沒有出處', { ...photo, by: '' }],
  ['太長', { ...photo, src: `https://a.tw/${'a'.repeat(1000)}` }],
  ['不是物件', 'https://a.tw/a.jpg'],
  ['陣列', [photo]],
])('不合規定的照片存不進去：%s', async (_, bad) => {
  const { a, tripId, id, now } = await start()
  await expect(send(a, tripId, { t: 'stop.update', id, patch: { photo: bad as Photo } })).rejects.toThrow('invalid_input')
  expect((await now()).photo).toBeNull()
})

test('自動找到的照片：只存第一次的，不蓋掉選好的，不列在最近修改', async () => {
  const { a, guest, tripId, id, now } = await start()
  const auto = (u: SupabaseClient, name: string, p: unknown) => call<boolean>(u, 'photo_stop', { p_trip: tripId, p_stop: id, p_name: name, p_photo: p })
  const before = await read(a, tripId)
  expect(await auto(a, '赤崁樓', photo)).toBe(false)
  expect(await auto(guest, '安平古堡', photo)).toBe(true)
  expect(await auto(a, '安平古堡', { ...photo, by: '別人' })).toBe(false)
  expect((await now()).photo).toEqual(photo)
  const after = await read(a, tripId)
  expect(after.trip.rev).toBe(before.trip.rev + 1)
  expect(after.changes).toEqual(before.changes)
  await expect(auto(a, '安平古堡', { ...photo, src: 'http://a.tw' })).rejects.toThrow('invalid_input')
  await expect(auto(a, '安平古堡', null)).rejects.toThrow('invalid_input')
  await expect(auto(await newUser(), '安平古堡', photo)).rejects.toThrow('not_member')
})
