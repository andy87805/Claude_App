import { nightChoices, staysOn, stayText } from '@/lib/stays'
import type { Stay } from '@/lib/types'
import { day, snapshot, stop } from './fixtures'

const stay = (nights: number): Stay => ({ nights, outMin: 660, meals: null, paid: null, site: '', booker: null, alt: '' })
const days = ['2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05'].map((date, i) => day(`d${i + 1}`, { date }))
const hotel = (id: string, dayId: string, nights: number, more = {}) => stop(id, 'a0', { kind: 'stay', dayId, stay: stay(nights), ...more })

test('住兩晚：入住日、中間、退房日都看得到，再後面就沒有', () => {
  const view = snapshot({ days, stops: [hotel('h', 'd1', 2), stop('a', 'a1')] })
  expect(days.map((d) => staysOn(view, d.date).map((n) => [n.stop.id, n.night]))).toEqual([[['h', 1]], [['h', 2]], [['h', 0]], []])
  expect(staysOn(view, '2027-02-03')[0]).toMatchObject({ from: '2027-02-02', to: '2027-02-04' })
})

test('換飯店那天，先退房再入住；刪掉的不算', () => {
  const view = snapshot({ days, stops: [hotel('b', 'd3', 1), hotel('x', 'd3', 1, { deleted: true }), hotel('a', 'd1', 2)] })
  expect(staysOn(view, '2027-02-04').map((n) => [n.stop.id, n.night])).toEqual([['a', 0], ['b', 1]])
})

test('最多選到旅程最後一天退房；最後一天才入住也至少一晚', () => {
  expect(nightChoices(days, 'd1', 1)).toEqual([1, 2, 3])
  expect(nightChoices(days, 'd4', 1)).toEqual([1])
  // 改過旅程日期後，原本選的晚數還在選單裡
  expect(nightChoices(days, 'd3', 5)).toEqual([1, 5])
})

test('日期寫成一句話，跨年也對', () => {
  expect(stayText('2027-02-02', '2027-02-04', 2)).toBe('2/2 入住，2/4 退房，住 2 晚')
  const view = snapshot({ days: [day('z', { date: '2026-12-31' })], stops: [hotel('h', 'z', 1)] })
  expect(staysOn(view, '2026-12-31')[0]!.to).toBe('2027-01-01')
})
