import { durationText, toMinutes, toTime, whenText } from '@/lib/text'

test('whenText：今天只顯示時間，其他天加上日期', () => {
  const at = (d: number, h: number, m: number) => new Date(2027, 1, d, h, m)
  expect(whenText(at(10, 9, 5).toISOString(), at(10, 23, 0))).toBe('今天 09:05')
  expect(whenText(at(9, 23, 59).toISOString(), at(10, 0, 1))).toBe('2/9 23:59')
})

test('時間換算', () => {
  expect([0, 25, 60, 90].map(durationText)).toEqual(['0 分', '25 分', '1 小時', '1 小時 30 分'])
  expect([toMinutes('09:30'), toMinutes(''), toTime(570), toTime(0)]).toEqual([570, null, '09:30', '00:00'])
})
