import { expect, test } from 'vitest'
import { boardTime, canStamp, daysUntil, nextStop, onlyRide } from '@/lib/next'
import { schedule } from '@/lib/schedule'
import { day, stop } from './fixtures'

const next = (...stamped: (boolean | undefined)[]) =>
  nextStop(schedule(day('d1'), stamped.map((s, i) => stop(`${i + 1}`, `a${i}`, { stamped: s })), []))?.stop.id ?? null

test('下一站是第一個還沒蓋章的', () => {
  expect(next(false, false, false)).toBe('1')
  expect(next(true, false, false)).toBe('2')
  expect(next(true, false, true)).toBe('2')
  expect(next(undefined, false)).toBe('1')
})

test('都蓋完了，或這天沒有地點，就沒有下一站', () => {
  expect(next(true, true)).toBeNull()
  expect(next()).toBeNull()
})

test('今天和之前的日子可以蓋章，還沒到的不行', () => {
  expect(['2027-02-09', '2027-02-10', '2027-02-11'].map((d) => canStamp(d, '2027-02-10'))).toEqual([true, true, false])
})

test('還有幾天出發', () => {
  expect(daysUntil('2027-02-10', '2026-12-25')).toBe(47)
  expect(daysUntil('2027-02-10', '2027-02-10')).toBe(0)
})

test('整天只有搭車搭飛機時，看板寫自己那一班的時間；自己沒搭就不寫時間', () => {
  const fly = (id: string, fixedMin: number | null, who: string[]) => stop(id, `a${id}`, { kind: 'flight', stayMin: 0, fixedMin, flight: { no: id, from: '桃園', to: '成田', code: '', who } })
  const at = (me: string, ...stops: ReturnType<typeof stop>[]) => {
    const timed = schedule(day('d1', { startMin: 540 }), stops, [], 3)
    return [onlyRide(timed, me)?.stop.id, boardTime(day('d1', { startMin: 540 }), timed, me)]
  }
  expect(at('甲', fly('1', 640, ['甲']), fly('2', 900, ['乙', '丙']))).toEqual(['1', ' 10:40起飛'])
  expect(at('乙', fly('1', 640, ['甲']), fly('2', 900, ['乙', '丙']))).toEqual(['2', ' 15:00起飛'])
  expect(at('甲', fly('2', 900, ['乙', '丙']))).toEqual([undefined, ''])
  expect(at('甲', fly('1', null, []))).toEqual(['1', ''])
  expect(at('甲', stop('1', 'a1', { kind: 'ride', stayMin: 0, fixedMin: 600 }))).toEqual(['1', ' 10:00出發'])
  expect(at('甲', fly('1', 640, []), stop('2', 'a2'))).toEqual([undefined, ' 09:00出發'])
  expect(at('甲')).toEqual([undefined, ' 09:00出發'])
})
