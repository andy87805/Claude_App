import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Feed } from '@/lib/ics'
import type { Snapshot } from '@/lib/types'
import { anon, call, enter, join, newTrip, newUser } from './helpers'
import { quote, sql } from './sql'

async function setup() {
  const [a, b, guest, stranger] = await Promise.all([newUser(), newUser(), newUser(), newUser()])
  const { tripId, password, inviteCode } = await newTrip(a, ['乙'])
  await enter(b, password, '乙')
  await join(guest, inviteCode, { name: '客人' })
  const get = () => call<Snapshot>(a, 'get_trip', { p_trip: tripId })
  const s = await get()
  const id = Object.fromEntries(s.members.map((m) => [m.name, m.id])) as Record<'甲' | '乙' | '客人', string>
  const send = (op: unknown) => call(a, 'apply_op', { p_trip: tripId, p_id: randomUUID(), p_op: op })
  const add = (name: string, more: object) => send({ t: 'stop.add', stop: { id: randomUUID(), dayId: s.days[0]!.id, rank: 'a0', name, placeId: null, stayMin: 60, fixedMin: 540, sticker: 'pin', note: '秘密備註', ...more } })
  const flight = (who: string[]) => ({ no: 'BR1', from: '桃園', to: '成田', code: 'SECRET', who })
  await add('全部的人', { kind: 'flight', flight: flight([]) })
  await add('甲的', { kind: 'flight', flight: flight([id.甲]), rank: 'a1' })
  await add('古堡', { kind: 'place', rank: 'a2' })
  await add('飯店', { kind: 'stay', stay: { nights: 2, outMin: 660, meals: null, paid: true, site: 'Trip.com', booker: id.甲, alt: 'ホテル' }, rank: 'a3' })
  const link = (u: SupabaseClient) => call<string>(u, 'calendar_link', { p_trip: tripId })
  const feed = (token: string) => call<Feed | null>(anon(), 'calendar_feed', { p_token: token })
  return { a, b, guest, stranger, tripId, id, get, send, link, feed }
}
const names = (f: Feed | null) => f?.stops.map((s) => s.name)

test('每個人有自己固定的網址，只有自己搭的航班；不含訂位代號、備註和一般地點', async () => {
  const { a, b, guest, stranger, link, feed } = await setup()
  const [mine, theirs, other] = await Promise.all([link(a), link(b), link(guest)])
  expect(mine).toMatch(/^[0-9a-f]{32}$/)
  expect(await link(a)).toBe(mine)
  expect(new Set([mine, theirs, other]).size).toBe(3)
  const f = await feed(mine)
  expect(names(f)).toEqual(['全部的人', '甲的', '飯店'])
  expect(names(await feed(theirs))).toEqual(['全部的人', '飯店'])
  expect(names(await feed(other))).toEqual(['全部的人', '飯店'])
  expect(f).toMatchObject({ name: '測試旅程', tz: 'Asia/Taipei', stops: [{ kind: 'flight', date: '2027-02-10', fixedMin: 540, flight: { no: 'BR1', from: '桃園', to: '成田' }, stay: null }, {}, { kind: 'stay', stay: { nights: 2, outMin: 660, alt: 'ホテル' }, flight: null }] })
  for (const secret of ['SECRET', '秘密備註', 'Trip.com']) expect(JSON.stringify(f)).not.toContain(secret)
  await expect(link(stranger)).rejects.toThrow('not_member')
  await expect(call(anon(), 'calendar_link', { p_trip: randomUUID() })).rejects.toThrow()
  expect(await feed('0'.repeat(32))).toBeNull()
  expect((await a.from('calendar_links').select('*')).error).not.toBeNull()
})

test('沒去的家人看得到全部的航班；移除的客人、刪掉的旅程就讀不到', async () => {
  const { a, b, guest, tripId, id, link, feed } = await setup()
  const [mine, theirs, other] = await Promise.all([link(a), link(b), link(guest)])
  await call(a, 'set_going', { p_trip: tripId, p_member: id.乙, p_going: false })
  expect(names(await feed(theirs))).toEqual(['全部的人', '甲的', '飯店'])
  await call(a, 'remove_member', { p_trip: tripId, p_member: id.客人 })
  expect(await feed(other)).toBeNull()
  await call(a, 'delete_trip', { p_trip: tripId })
  expect(await feed(mine)).toBeNull()
})

test('共用相簿：每個人都看得到、能拿掉；別的網址不收；備份救得回來', async () => {
  const { a, guest, tripId, get, send } = await setup()
  const album = async () => (await get()).trip.album
  expect(await album()).toBe('')
  const url = 'https://photos.app.goo.gl/AbC123'
  await send({ t: 'trip.update', patch: { album: ` ${url} ` } })
  expect((await call<Snapshot>(guest, 'get_trip', { p_trip: tripId })).trip.album).toBe(url)
  for (const bad of ['https://evil.com/x', 'http://photos.app.goo.gl/x', 'javascript:alert(1)', `${url} x`, `https://photos.google.com/${'x'.repeat(401)}`]) await expect(send({ t: 'trip.update', patch: { album: bad } }), bad).rejects.toThrow('invalid_input')
  sql('select private.daily()')
  await send({ t: 'trip.update', patch: { album: '' } })
  expect(await album()).toBe('')
  await send({ t: 'trip.update', patch: { album: '', name: '改名' } })
  sql(`select private.restore_backup((now() at time zone 'Asia/Taipei')::date, ${quote(tripId)})`)
  expect(await album()).toBe(url)
})
