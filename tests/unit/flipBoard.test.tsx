// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { FlipBoard } from '@/components/FlipBoard'

/** 目前看板上的字：上下兩半都要是同一個字才算翻完 */
const shown = (row: string) =>
  [...document.querySelectorAll(`.${row} .cell`)].map((c) => {
    const [top, bottom] = [c.querySelector('.t')!.textContent, c.querySelector('.u')!.textContent]
    return top === bottom ? top : '?'
  }).join('').trimEnd()

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete (Element.prototype as Partial<Element>).animate
})

test('減少動態效果時，字立刻就是對的', () => {
  const { rerender } = render(<FlipBoard title="府城到安平" message="09:30 出發" spoken="" />)
  expect(shown('big')).toBe('府城到安平')
  rerender(<FlipBoard title="嘉南平原" message="乙移動安平古堡" spoken="乙調整了順序" />)
  expect(shown('big')).toBe('嘉南平原')
  expect(shown('small')).toBe('乙移動安平古堡')
  expect(screen.getByRole('status').textContent).toBe('乙調整了順序')
})

test('翻到一半又換標題，最後停在最新的字', async () => {
  // 假的動畫：30 毫秒後結束
  Element.prototype.animate = function () {
    const animation = { onfinish: null as null | (() => void), cancel() {} }
    setTimeout(() => animation.onfinish?.(), 30)
    return animation as unknown as Animation
  }
  const { rerender } = render(<FlipBoard title="府城到安平" message="一" spoken="" />)
  await act(() => vi.advanceTimersByTimeAsync(100))
  rerender(<FlipBoard title="嘉南平原" message="二" spoken="" />)
  await act(() => vi.advanceTimersByTimeAsync(100))
  rerender(<FlipBoard title="高雄港邊" message="三" spoken="" />)
  await act(() => vi.advanceTimersByTimeAsync(5000))
  expect(shown('big')).toBe('高雄港邊')
  expect(shown('small')).toBe('三')
})

test('翻動的格子不會被念出來', () => {
  render(<FlipBoard title="府城到安平" message="一" spoken="" />)
  expect(document.querySelector('.big')!.closest('[aria-hidden="true"]')).toBeTruthy()
})
