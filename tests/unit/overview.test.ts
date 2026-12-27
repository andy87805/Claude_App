import { segments, overviewBoard } from '@/lib/overview'
import type { Stay, Stop } from '@/lib/types'
import { day, snapshot, stop } from './fixtures'

const stay = (nights: number, paid: boolean | null = null): Stay => ({ nights, outMin: null, meals: null, paid, site: '', booker: null, alt: '' })
const hotel = (name: string, dayId: string, nights: number) => stop(name, 'a0', { dayId, kind: 'stay', stay: stay(nights) })
const days = ['10', '11', '12', '13', '14'].map((d) => day(`d${d}`, { date: `2027-02-${d}` }))
const trip = (...stops: Stop[]) => snapshot({ days, stops })
const shape = (...stops: Stop[]) => segments(trip(...stops)).map((g) => [g.stays.map((n) => n.stop.name).join('、') || g.title, g.days.map((d) => d.day.id).join(' '), g.move])

test('照當晚的住宿分段，最後一天是回家；沒訂住宿的晚上自己一段', () => {
  expect(shape(hotel('南', 'd10', 2), hotel('北', 'd13', 1))).toEqual([
    ['南', 'd10 d11', false], ['還沒有住宿', 'd12', false], ['北', 'd13', false], ['回家', 'd14', false],
  ])
  expect(shape()).toEqual([['還沒有住宿', 'd10 d11 d12 d13', false], ['回家', 'd14', false]])
  expect(segments(snapshot({ days: [days[0]!], stops: [] })).map((g) => g.title)).toEqual(['當天來回'])
})

test('換住宿那天沒有航班或交通要提醒；有就不用。同一間連著訂兩次不算換', () => {
  const [a, b] = [hotel('南', 'd10', 2), hotel('北', 'd12', 2)]
  expect(shape(a, b)[1]).toEqual(['北', 'd12 d13', true])
  expect(shape(a, b, stop('景點', 'a1', { dayId: 'd12' }))[1]![2]).toBe(true)
  expect(shape(a, b, stop('新幹線', 'a1', { dayId: 'd12', kind: 'ride' }))[1]![2]).toBe(false)
  expect(shape(a, b, stop('刪掉的車', 'a1', { dayId: 'd12', kind: 'ride', deleted: true }))[1]![2]).toBe(true)
  expect(shape(a, { ...hotel('南', 'd12', 2), id: '再訂一次' })[1]![2]).toBe(false)
})

test('看板說還有幾天是空的', () => {
  expect(overviewBoard(trip(hotel('南', 'd10', 4)))).toBe('還有5天是空的')
  expect(overviewBoard(trip(stop('a', 'a0', { dayId: 'd10' })))).toBe('還有4天是空的')
  expect(overviewBoard(trip(...days.map((d) => stop(d.id, 'a0', { dayId: d.id }))))).toBe('每天都有行程了')
})
