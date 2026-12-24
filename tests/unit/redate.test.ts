import { cutDays, overlaps } from '@/lib/redate'
import { day, snapshot, stop } from './fixtures'

/** 2/10 有 a b，2/11 有 c，2/12 有 e f 和刪掉的 g */
const view = snapshot({
  trip: { ...snapshot().trip, endDate: '2027-02-12' },
  days: [day('d1'), day('d2', { date: '2027-02-11' }), day('d3', { date: '2027-02-12' })],
  stops: [
    stop('a', 'a0'), stop('b', 'a1'), stop('c', 'a0', { dayId: 'd2' }),
    stop('e', 'a0', { dayId: 'd3' }), stop('f', 'a1', { dayId: 'd3' }), stop('g', 'a2', { dayId: 'd3', deleted: true }),
  ],
})

test('沒有縮短就沒有要拿掉的天', () => {
  expect(cutDays(view, '2027-02-11', '2027-02-13', 'order')).toEqual([])
  expect(cutDays(view, '2027-02-09', '2027-02-12', 'dates')).toEqual([])
})

test('留在原本的日期：頭尾拿掉的，地點移到最近的一天', () => {
  expect(cutDays(view, '2027-02-11', '2027-02-11', 'dates')).toEqual([
    { index: 0, date: '2027-02-10', stops: 2, to: { index: 0, date: '2027-02-11' } },
    { index: 2, date: '2027-02-12', stops: 2, to: { index: 0, date: '2027-02-11' } },
  ])
})

test('整趟一起移：拿掉最後幾天，寫的是新的日期', () => {
  expect(cutDays(view, '2027-03-01', '2027-03-02', 'order')).toEqual([
    { index: 2, date: '2027-02-12', stops: 2, to: { index: 1, date: '2027-03-02' } },
  ])
})

test('跨月、跨年也對', () => {
  expect(cutDays(view, '2026-12-31', '2027-01-01', 'order')[0]!.to).toEqual({ index: 1, date: '2027-01-01' })
})

test('新舊日期有沒有重疊', () => {
  expect(overlaps(view.trip, '2027-02-12', '2027-02-14')).toBe(true)
  expect(overlaps(view.trip, '2027-02-13', '2027-02-15')).toBe(false)
  expect(overlaps(view.trip, '2027-02-07', '2027-02-09')).toBe(false)
})
