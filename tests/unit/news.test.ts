import { expect, test } from 'vitest'
import { freshNews, stopOf } from '@/lib/useNews'
import type { Change } from '@/lib/types'
import { snapshot } from './fixtures'

const change = (rev: number, memberId: string): Change => ({
  id: `c${rev}`, rev, memberId, memberName: memberId, at: '2027-02-10T00:00:00Z', op: { t: 'stop.remove', id: 'a' }, label: 'a', sameDay: true, undone: false, undoOf: null,
})

test('自己改的不算', () => {
  expect(freshNews(1, snapshot({ changes: [change(2, 'm1')] }))).toBeNull()
})

test('一次來好幾筆，只看最新的那一筆', () => {
  expect(freshNews(1, snapshot({ changes: [change(4, 'm1'), change(3, 'm2'), change(2, 'm3')] }))?.id).toBe('c3')
})

test('看過的不再算一次', () => {
  expect(freshNews(3, snapshot({ changes: [change(3, 'm2')] }))).toBeNull()
})

test('改旅程跟哪一站都無關', () => {
  expect(stopOf({ t: 'trip.update', patch: { name: '東京' } })).toBeNull()
})
