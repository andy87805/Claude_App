import { addDays, diffDays, gridWeeks, nowInTaipei, weekStart, weekday } from '@/lib/dates'

test('加減天數會跨月和跨年', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  expect(diffDays('2026-12-30', '2027-01-02')).toBe(3)
})

test('星期幾從週日算 0', () => {
  expect(weekday('2027-01-03')).toBe(0)
  expect(weekday('2027-01-02')).toBe(6)
  expect(weekStart('2027-01-02')).toBe('2026-12-27')
  expect(weekStart('2027-01-03')).toBe('2027-01-03')
})

test('月曆只列出該月需要的週數', () => {
  expect(gridWeeks('2027-01-15')).toEqual(['2026-12-27', '2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31'])
  expect(gridWeeks('2026-02-01')).toHaveLength(4) // 2026/2 從週日開始、剛好四週
})

test('伺服器在別的時區時，今天仍以台灣為準', () => {
  expect(nowInTaipei(new Date('2027-01-01T16:05:00Z'))).toEqual({ date: '2027-01-02', time: '00:05' })
  expect(nowInTaipei(new Date('2027-01-01T15:59:00Z'))).toEqual({ date: '2027-01-01', time: '23:59' })
})
