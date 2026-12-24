import type { SupabaseClient } from '@supabase/supabase-js'
import type { Flight, Op, Snapshot, Stay } from '@/lib/types'
import { call, newTrip, newUser } from './helpers'

const read = (u: SupabaseClient, trip: string) => call<Snapshot>(u, 'get_trip', { p_trip: trip })
const send = (u: SupabaseClient, trip: string, op: Op, id = crypto.randomUUID()) => call<number>(u, 'apply_op', { p_trip: trip, p_id: id, p_op: op })

async function start() {
  const a = await newUser()
  const { tripId } = await newTrip(a)
  const view = await read(a, tripId)
  const stay: Stay = { nights: 2, outMin: 660, meals: 'breakfast', paid: true, site: 'Booking.com', booker: view.me, alt: 'ホテル東誠' }
  const row = { id: crypto.randomUUID(), dayId: view.days[0]!.id, rank: 'a0', name: '東誠飯店', placeId: null, stayMin: 0, fixedMin: 900, sticker: 'hotel', note: '訂單 123' }
  return { a, tripId, view, stay, row, now: async () => (await read(a, tripId)).stops[0]! }
}

test('住宿的資料存得進去、改得了、可以復原', async () => {
  const { a, tripId, stay, row, now } = await start()
  await send(a, tripId, { t: 'stop.add', stop: { ...row, kind: 'stay', stay }, at: { lat: 35.7, lon: 139.77, pinned: false } })
  expect(await now()).toMatchObject({ ...row, kind: 'stay', stay, photo: null, lat: 35.7 })
  const change = crypto.randomUUID()
  await send(a, tripId, { t: 'stop.update', id: row.id, patch: { stay: { ...stay, nights: 3, paid: null, meals: null, outMin: null, booker: null } } }, change)
  expect((await now()).stay).toEqual({ ...stay, nights: 3, paid: null, meals: null, outMin: null, booker: null })
  await call(a, 'undo_change', { p_trip: tripId, p_change: change, p_id: crypto.randomUUID(), p_force: false })
  expect((await now()).stay).toEqual(stay)
})

test('舊版的 app 沒送種類，就是地點；其他種類照存', async () => {
  const { a, tripId, row, now } = await start()
  await send(a, tripId, { t: 'stop.add', stop: row })
  expect(await now()).toMatchObject({ kind: 'place', stay: null })
  await send(a, tripId, { t: 'stop.add', stop: { ...row, id: crypto.randomUUID(), rank: 'b0', kind: 'flight' } })
  expect((await read(a, tripId)).stops.map((s) => s.kind)).toEqual(['place', 'flight'])
})

test('不合規定的住宿存不進去', async () => {
  const { a, tripId, stay, row } = await start()
  const add = (more: object) => send(a, tripId, { t: 'stop.add', stop: { ...row, id: crypto.randomUUID(), ...more } } as Op)
  const bad: object[] = [
    { kind: 'stay' }, { stay }, { kind: 'place', stay }, { kind: 'castle' },
    ...[{ nights: 0 }, { nights: 31 }, { nights: '2' }, { nights: 1.5 }, { nights: null }, { outMin: 1440 }, { outMin: -1 }, { outMin: '9' }, { meals: 'lunch' }, { meals: 5 }, { alt: 'a'.repeat(61) }, { alt: null },
      { paid: 'yes' }, { site: 'a'.repeat(41) }, { site: null }, { booker: '爸爸' }, { booker: 5 }, { more: 1 }, { site: undefined }].map((x) => ({ kind: 'stay', stay: { ...stay, ...x } })),
  ]
  for (const more of bad) await expect(add(more), JSON.stringify(more)).rejects.toThrow('invalid_input')
  await add({ kind: 'stay', stay })
  const id = (await read(a, tripId)).stops[0]!.id
  await expect(send(a, tripId, { t: 'stop.update', id, patch: { stay: null as unknown as Stay } })).rejects.toThrow('invalid_input')
})

test('航班的資料存得進去；格式不對、或不是航班就不收', async () => {
  const { a, tripId, view, row, now } = await start()
  const flight: Flight = { no: 'CI 108', from: '桃園 TPE', to: '成田 NRT', code: 'ABC123', who: [view.me, crypto.randomUUID()] }
  const add = (more: object) => send(a, tripId, { t: 'stop.add', stop: { ...row, id: crypto.randomUUID(), kind: 'flight', flight, ...more } } as Op)
  for (const x of [{ who: ['甲'] }, { who: 'x' }, { who: null }, { who: [5] }, { who: Array(21).fill(view.me) }, { no: 'a'.repeat(13) }, { code: null }, { from: 1 }, { more: 1 }]) {
    await expect(add({ flight: { ...flight, ...x } }), JSON.stringify(x)).rejects.toThrow('invalid_input')
  }
  await expect(add({ kind: 'ride' })).rejects.toThrow('invalid_input')
  await add({})
  expect((await now()).flight).toEqual(flight)
  await send(a, tripId, { t: 'stop.update', id: (await now()).id, patch: { flight: { ...flight, who: [] } } })
  expect((await now()).flight!.who).toEqual([])
})
