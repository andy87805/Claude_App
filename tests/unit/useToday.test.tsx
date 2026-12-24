// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { useToday } from '@/lib/useToday'

test('改了時區，當地的今天馬上跟著變', () => {
  vi.useFakeTimers({ now: new Date('2027-02-10T15:30:00Z') })
  const { result, rerender } = renderHook(({ tz }) => useToday(tz), { initialProps: { tz: 'Asia/Taipei' } })
  expect(result.current).toBe('2027-02-10')
  rerender({ tz: 'Asia/Tokyo' })
  expect(result.current).toBe('2027-02-11')
  vi.useRealTimers()
})
