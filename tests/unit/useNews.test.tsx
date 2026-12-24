// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { Change } from '@/lib/types'
import { useNews } from '@/lib/useNews'
import { snapshot } from './fixtures'

test('兩位家人輪流打字：每人第一次才算新的，之後都算同一件事', () => {
  const at = (rev: number, memberId: string, id: string) => {
    const change: Change = { id: `c${rev}`, rev, memberId, memberName: memberId, at: '', op: { t: 'stop.update', id, patch: { note: `${rev}` } }, label: id, sameDay: true, undone: false, undoOf: null }
    return snapshot({ trip: { ...snapshot().trip, rev }, changes: [change] })
  }
  const { result, rerender } = renderHook(({ view }) => useNews(view, true), { initialProps: { view: snapshot() } })
  const again = [at(2, 'm2', 'a'), at(3, 'm3', 'b'), at(4, 'm2', 'a'), at(5, 'm3', 'b')].map((view) => {
    rerender({ view })
    return result.current?.again
  })
  expect(again).toEqual([false, false, true, true])
})
