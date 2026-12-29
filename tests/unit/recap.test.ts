import { expect, test } from 'vitest'
import { recapOf, recapText } from '@/lib/recap'
import type { Cost, Stay } from '@/lib/types'
import { day, snapshot, stop } from './fixtures'

const stay = (nights: number): Stay => ({ nights, outMin: null, meals: null, paid: null, site: '', booker: null, alt: '' })
const flight = (from: string, to: string) => ({ no: '', from, to, code: '', who: [] })
const days = ['10', '11', '12'].map((d) => day(`d${d}`, { date: `2027-02-${d}` }))
const trip = { ...snapshot().trip, endDate: '2027-02-12' }

test('分開搭的飛機算一趟，同一晚訂兩間算一晚，去兩次的地方算一個', () => {
  const r = recapOf(snapshot({ trip, days, stops: [
    stop('f1', 'a0', { dayId: 'd10', kind: 'flight', flight: flight('TPE', 'NRT') }), stop('f2', 'a1', { dayId: 'd10', kind: 'flight', flight: flight('TPE', 'NRT') }),
    stop('h1', 'a2', { dayId: 'd10', kind: 'stay', stay: stay(2) }), stop('h2', 'a3', { dayId: 'd11', kind: 'stay', stay: stay(1) }),
    stop('s1', 'a4', { dayId: 'd10', name: '神社' }), stop('s2', 'a0', { dayId: 'd11', name: '神社' }), stop('s3', 'a1', { dayId: 'd12', name: '市場' }), stop('gone', 'a2', { dayId: 'd12', deleted: true }),
  ] }))
  expect(recapText(r)).toBe('3 天、2 個地方、2 晚住宿、1 趟飛機')
  expect(r.places.map((p) => p.name)).toEqual(['神社', '市場'])
  expect(r.cost).toBe('')
})

test('有蓋章就只算蓋過的；花費不算還錢；沒有的不列', () => {
  const cost = (id: string, amount: number, repay = false): Cost => ({ id, name: id, amount, currency: 'TWD', rate: 1, payer: 'm1', split: ['m1'], date: null, repay, memberId: 'm1' })
  const r = recapOf(snapshot({ trip, days, costs: [cost('a', 1200), cost('b', 300, true)], stops: [stop('去了', 'a0', { dayId: 'd10', stamped: true }), stop('沒去', 'a1', { dayId: 'd10' })] }))
  expect(recapText(r)).toBe('3 天、1 個地方')
  expect(r.cost).toBe('1,200 元')
  expect(recapText(recapOf(snapshot({ trip, days, stops: [] })))).toBe('3 天')
})
