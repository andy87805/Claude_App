// @vitest-environment jsdom
import { balances, costText, currencies, fresh, refreshRates, savedRate, settle, spent } from '@/lib/money'
import { applyOp } from '@/lib/ops'
import type { Cost } from '@/lib/types'
import { ZONES } from '@/lib/zones'
import { snapshot } from './fixtures'

let n = 0
const cost = (payer: string, amount: number, split: string[], more: Partial<Cost> = {}): Cost => ({
  id: `c${n++}`, name: '晚餐', amount, currency: 'TWD', rate: 1, payer, split, date: null, repay: false, memberId: payer, ...more,
})
const show = (costs: Cost[]) => settle(costs).map((p) => `${p.from}→${p.to} ${p.amount}`)

test('平分：先付的人收回別人的份；沒分到的不用出', () => {
  const costs = [cost('a', 900, ['a', 'b', 'c']), cost('b', 100, ['c'])]
  expect(balances(costs)).toEqual({ a: 600, b: -200, c: -400 })
  expect(show(costs)).toEqual(['c→a 400', 'b→a 200'])
  expect(spent(costs)).toBe(1000)
})

test('外幣照那一筆自己的匯率換算', () => {
  const costs = [cost('a', 10_000, ['a', 'b'], { currency: 'JPY', rate: 0.2 }), cost('a', 10_000, ['a', 'b'], { currency: 'JPY', rate: 0.25 })]
  expect(spent(costs)).toBe(4500)
  expect(show(costs)).toEqual(['b→a 2250'])
})

test('照著還完就清了，還錢不算在花費裡；除不盡的零頭不會一直出現', () => {
  const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  let costs = [cost('a', 1000, people), cost('b', 777, people), cost('c', 1234, ['a', 'g']), cost('d', 3, people)]
  const total = spent(costs)
  const plan = settle(costs)
  expect(plan.length).toBeLessThan(people.length)
  for (const p of plan) costs = [...costs, cost(p.from, p.amount, [p.to], { repay: true })]
  expect(settle(costs)).toEqual([])
  expect(spent(costs)).toBe(total)
  expect(settle([])).toEqual([])
})

test('幣別：每個時區都有，台灣只有台幣；金額寫法', () => {
  expect(currencies('Asia/Taipei')).toEqual(['TWD'])
  expect(currencies('Asia/Tokyo')).toEqual(['JPY', 'TWD'])
  expect(currencies('Asia/Bangkok')).toEqual(['THB', 'VND', 'TWD'])
  expect(currencies('Mars/Base')).toEqual(['TWD'])
  // 英國的時區也包含愛爾蘭和葡萄牙
  expect(currencies('Europe/London')).toEqual(['GBP', 'EUR', 'TWD'])
  for (const tz of ['America/Denver', 'America/Phoenix']) expect(currencies(tz)).toEqual(['USD', 'TWD'])
  for (const [tz] of ZONES) if (tz !== 'Asia/Taipei') expect(currencies(tz).length, tz).toBeGreaterThan(1)
  expect(costText(47000, 'JPY')).toBe('¥47,000')
  expect(costText(12.5, 'USD')).toBe('US$12.5')
  expect(costText(1500, 'TWD')).toBe('1,500 元')
})

describe('匯率', () => {
  const answer = (rates: unknown, result = 'success') => vi.fn(async () => new Response(JSON.stringify({ result, rates })))
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ now: new Date('2027-02-10T03:00:00Z') })
  })
  afterEach(() => vi.useRealTimers())

  test('查一次就存起來，12 小時內不再查', async () => {
    const get = answer({ TWD: 1, JPY: 4.905844, KRW: 45.1234, USD: 0.0312 })
    expect(savedRate('JPY')).toBeNull()
    await refreshRates(get)
    expect(savedRate('JPY')).toBe(0.2038)
    expect(savedRate('USD')).toBe(32.05)
    expect(savedRate('TWD')).toBe(1)
    expect(fresh()).toBe(true)
    await refreshRates(get)
    expect(get).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2027-02-10T15:01:00Z'))
    await refreshRates(get)
    expect(get).toHaveBeenCalledTimes(2)
  })

  test('查不到或內容不對：留著上次的', async () => {
    await refreshRates(answer({ JPY: 5 }))
    vi.setSystemTime(new Date('2027-02-12T03:00:00Z'))
    await refreshRates(async () => { throw new TypeError('offline') })
    await refreshRates(answer({ JPY: 'x', USD: -1 }))
    await refreshRates(answer({ JPY: 9 }, 'error'))
    await refreshRates(async () => new Response('壞掉', { status: 500 }))
    expect(savedRate('JPY')).toBe(0.2)
    expect(savedRate('USD')).toBeNull()
  })
})

test('前端先套用：記、改、刪；記過的不會重複', () => {
  const { memberId: _, ...c } = cost('m1', 100, ['m1'])
  const one = applyOp(snapshot(), { t: 'cost.add', ...c })
  expect(one.costs).toEqual([{ ...c, memberId: 'm1' }])
  expect(applyOp(one, { t: 'cost.add', ...c }).costs).toHaveLength(1)
  expect(applyOp(one, { t: 'cost.edit', ...c, amount: 200 }).costs![0]).toMatchObject({ amount: 200, memberId: 'm1' })
  expect(applyOp(one, { t: 'cost.remove', id: c.id }).costs).toEqual([])
})
