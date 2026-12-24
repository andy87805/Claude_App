// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { ART } from '@/art/stickers'
import { Sticker } from '@/components/Sticker'
import { STICKERS } from '@/lib/stickers'

afterEach(cleanup)
const html = (id: string) => render(<Sticker id={id} />).container.innerHTML

test('24 種貼紙都有圖', () => {
  expect(STICKERS).toHaveLength(24)
  expect(STICKERS.filter((s) => !ART[s.id]?.length).map((s) => s.id)).toEqual([])
})

test('認不得的貼紙畫成「其他」', () => {
  expect(html('nope')).toBe(html('pin'))
})

test('每張貼紙有影子、白邊、本體三層，而且不會被念出來', () => {
  const { container } = render(<Sticker id="temple" />)
  expect(container.querySelectorAll('svg > g')).toHaveLength(3)
  expect(container.firstElementChild!.getAttribute('aria-hidden')).toBe('true')
})

test('路徑都是正常的數字', () => {
  const bad = Object.entries(ART).filter(([, shapes]) => shapes.some((s) => /NaN|undefined|Infinity/.test(s.d)))
  expect(bad.map(([id]) => id)).toEqual([])
})
