import type { SupabaseClient } from '@supabase/supabase-js'
import type { Op, Snapshot, TripPatch } from '@/lib/types'
import { dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import { call, create, enter, join, listen, newTrip, newUser } from './helpers'

const read = (u: SupabaseClient, trip: string) => call<Snapshot>(u, 'get_trip', { p_trip: trip })
const send = (u: SupabaseClient, trip: string, op: Op, id = crypto.randomUUID()) => call<number>(u, 'apply_op', { p_trip: trip, p_id: id, p_op: op })
const WAS = { startDate: '2027-02-10', endDate: '2027-02-12' }
const dates = (startDate: string, endDate: string, keep: 'order' | 'dates', more: TripPatch = {}): Op =>
  ({ t: 'trip.update', patch: { startDate, endDate, ...more }, keep, was: WAS })

/** 2/10 甲1 甲2、2/11 乙1 乙2、2/12 丙1 丙2，每天的標題是「日」加號碼 */
async function planned() {
  const a = await newUser()
  const { tripId, inviteCode, password } = await newTrip(a, ['乙'])
  const { days } = await read(a, tripId)
  const ids: Record<string, string> = {}
  for (const [i, d] of days.entries()) {
    await send(a, tripId, { t: 'day.update', id: d.id, patch: { title: `日${i + 1}` } })
    for (const [n, rank] of ['a0', 'a1'].entries()) {
      const name = `${'甲乙丙'[i]}${n + 1}`
      ids[name] = crypto.randomUUID()
      await send(a, tripId, { t: 'stop.add', stop: { id: ids[name]!, dayId: d.id, rank, name, placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '' } })
    }
  }
  return { a, tripId, inviteCode, password, ids }
}
const table = (s: Snapshot) => s.days.map((d) => [d.date.slice(5), d.title, dayStops(s, d.id).map((x) => x.name).join(' ')])

test('任何成員都能改名稱和時區；外人不行', async () => {
  const { a, tripId, password } = await planned()
  const b = await newUser()
  await enter(b, password, '乙')
  await send(b, tripId, { t: 'trip.update', patch: { name: ' 東京五天 ', tz: 'Asia/Tokyo' } })
  const s = await read(a, tripId)
  expect(s.trip).toMatchObject({ name: '東京五天', tz: 'Asia/Tokyo', ...WAS })
  expect(s.changes[0]).toMatchObject({ memberName: '乙', op: { t: 'trip.update' }, label: '測試旅程' })
  await expect(send(await newUser(), tripId, { t: 'trip.update', patch: { name: 'x' } })).rejects.toThrow('not_member')
})

test('去哪裡：建立時寫的字存得下來，之後能改；沒給的是空的，太長不行', async () => {
  const { a, tripId, password } = await planned()
  expect((await read(a, tripId)).trip.place).toBe('')
  await send(a, tripId, { t: 'trip.update', patch: { place: ' 群馬 ', tz: 'Asia/Tokyo' } })
  const s = await read(a, tripId)
  expect(s.trip).toMatchObject({ place: '群馬', tz: 'Asia/Tokyo', name: '測試旅程' })
  for (const place of ['  ', '字'.repeat(41)]) await expect(send(a, tripId, { t: 'trip.update', patch: { place } })).rejects.toThrow('invalid_input')
  const people = await enter(a, password, '甲')
  const made = await create(a, Object.values(people), { p_place: '法國巴黎', p_tz: 'Europe/Paris' })
  expect((await read(a, made)).trip).toMatchObject({ place: '法國巴黎', tz: 'Europe/Paris' })
})

test('整趟一起移：延後一天，每天的內容跟著走', async () => {
  const { a, tripId } = await planned()
  await send(a, tripId, dates('2027-02-11', '2027-02-13', 'order'))
  const s = await read(a, tripId)
  expect(s.trip).toMatchObject({ startDate: '2027-02-11', endDate: '2027-02-13' })
  expect(table(s)).toEqual([['02-11', '日1', '甲1 甲2'], ['02-12', '日2', '乙1 乙2'], ['02-13', '日3', '丙1 丙2']])
})

test('提早一天、留在原本的日期：前面多一天空白', async () => {
  const { a, tripId } = await planned()
  await send(a, tripId, dates('2027-02-09', '2027-02-12', 'dates'))
  expect(table(await read(a, tripId))).toEqual([['02-09', '', ''], ['02-10', '日1', '甲1 甲2'], ['02-11', '日2', '乙1 乙2'], ['02-12', '日3', '丙1 丙2']])
})

test('整趟一起移、又多一天：空白的在最後', async () => {
  const { a, tripId } = await planned()
  await send(a, tripId, dates('2027-02-20', '2027-02-23', 'order'))
  expect(table(await read(a, tripId)).map((r) => r[1])).toEqual(['日1', '日2', '日3', ''])
})

test('頭尾都縮掉：地點依先後移到剩下的那天，之後還能排在前後', async () => {
  const { a, tripId, ids } = await planned()
  await send(a, tripId, { t: 'stop.update', id: ids['丙1']!, patch: { stamped: true, note: '記得訂位' } })
  await send(a, tripId, dates('2027-02-11', '2027-02-11', 'dates'))
  const s = await read(a, tripId)
  expect(table(s)).toEqual([['02-11', '日2', '甲1 甲2 乙1 乙2 丙1 丙2']])
  expect(s.stops.find((x) => x.name === '丙1')).toMatchObject({ stamped: true, note: '記得訂位' })
  const dayId = s.days[0]!.id
  const moveTo = async (name: string, index: number) => {
    const others = dayStops(await read(a, tripId), dayId).filter((x) => x.name !== name)
    await send(a, tripId, { t: 'stop.move', id: ids[name]!, dayId, rank: rankAt(others, index) })
  }
  await moveTo('丙2', 0)
  await moveTo('甲1', 3)
  await moveTo('甲2', 5)
  expect(dayStops(await read(a, tripId), dayId).map((x) => x.name)).toEqual(['丙2', '乙1', '甲1', '乙2', '丙1', '甲2'])
})

test('整趟一起移、天數變少：最後幾天的地點移到新的最後一天', async () => {
  const { a, tripId } = await planned()
  await send(a, tripId, dates('2027-03-01', '2027-03-02', 'order'))
  expect(table(await read(a, tripId))).toEqual([['03-01', '日1', '甲1 甲2'], ['03-02', '日2', '乙1 乙2 丙1 丙2']])
})

test('被拿掉那天刪除過的地點，之後還救得回來', async () => {
  const { a, tripId, ids } = await planned()
  await send(a, tripId, { t: 'stop.remove', id: ids['丙1']! })
  const { changes } = await read(a, tripId)
  await send(a, tripId, dates('2027-02-10', '2027-02-11', 'dates'))
  await call(a, 'undo_change', { p_trip: tripId, p_change: changes[0]!.id, p_id: crypto.randomUUID(), p_force: false })
  expect(table(await read(a, tripId))[1]).toEqual(['02-11', '日2', '乙1 乙2 丙1 丙2'])
})

test('重送同一個操作只改一次；日期已經被家人改過就不套用', async () => {
  const { a, tripId } = await planned()
  const id = crypto.randomUUID()
  const op = dates('2027-02-11', '2027-02-13', 'order')
  const rev = await send(a, tripId, op, id)
  expect(await send(a, tripId, op, id)).toBe(rev)
  const s = await read(a, tripId)
  expect(s.trip.startDate).toBe('2027-02-11')
  await expect(send(a, tripId, dates('2027-02-12', '2027-02-14', 'order'))).rejects.toThrow('trip_changed')
  expect(await read(a, tripId)).toEqual(s)
})

test('改日期會通知家人，不能復原', async () => {
  const { a, tripId } = await planned()
  const phone = await listen(a, tripId)
  const rev = await send(a, tripId, dates('2027-02-11', '2027-02-13', 'order'))
  await vi.waitFor(() => expect(phone.got.map((g) => g.rev)).toContain(rev), 5000)
  await phone.close()
  const s = await read(a, tripId)
  await expect(call(a, 'undo_change', { p_trip: tripId, p_change: s.changes[0]!.id, p_id: crypto.randomUUID(), p_force: true })).rejects.toThrow('invalid_input')
  expect(await read(a, tripId)).toEqual(s)
})

test('不合理的內容一律不接受，行程不變', async () => {
  const { a, tripId } = await planned()
  const before = await read(a, tripId)
  const bad = [
    { t: 'trip.update', patch: {} },
    { t: 'trip.update', patch: { name: '  ' } },
    { t: 'trip.update', patch: { name: 'x'.repeat(41) } },
    { t: 'trip.update', patch: { tz: 'Mars/Base' } },
    { t: 'trip.update', patch: { rev: 1 } },
    { t: 'trip.update', patch: { startDate: '2027-02-09', endDate: '2027-02-12' }, was: WAS },
    dates('2027-02-13', '2027-02-12', 'order'),
    dates('2027-02-10', '2027-03-12', 'dates'),
    dates('2027-03-10', '2027-03-12', 'dates'),
    dates('昨天', '2027-02-12', 'dates'),
    dates('-infinity', 'infinity', 'dates'),
  ]
  for (const op of bad) await expect(send(a, tripId, op as Op), JSON.stringify(op)).rejects.toThrow('invalid_input')
  expect(await read(a, tripId)).toEqual(before)
})

test('國旗：建立和修改時記下是哪一國；舊版的 APP 改了地方就清掉；格式不對不收', async () => {
  const a = await newUser()
  const { tripId, people } = await newTrip(a)
  const country = async (id = tripId) => (await read(a, id)).trip.country
  expect(await country()).toBe('')
  await send(a, tripId, { t: 'trip.update', patch: { place: '德國、瑞士', tz: 'Europe/Paris', country: 'DE CH' } })
  expect(await country()).toBe('DE CH')
  const mine = await call<{ id: string; country: string; place: string; tz: string }[]>(a, 'my_trips', {})
  expect(mine.find((t) => t.id === tripId)).toMatchObject({ country: 'DE CH', place: '德國、瑞士', tz: 'Europe/Paris' })
  await send(a, tripId, { t: 'trip.update', patch: { name: '改名' } })
  expect(await country()).toBe('DE CH')
  for (const bad of ['jp', 'JP,KR', 'JP KR TW US', '<b>'])
    await expect(send(a, tripId, { t: 'trip.update', patch: { country: bad } })).rejects.toThrow('invalid_input')
  await send(a, tripId, { t: 'trip.update', patch: { place: '群馬' } })
  expect(await country()).toBe('')

  const made = await create(a, Object.values(people), { p_place: '群馬', p_tz: 'Asia/Tokyo', p_country: 'JP' })
  expect(await country(made)).toBe('JP')
  expect(await country(await create(a, Object.values(people), { p_place: '外婆家', p_country: '' }))).toBe('')
  await expect(create(a, Object.values(people), { p_country: 'japan' })).rejects.toThrow('invalid_input')
})
