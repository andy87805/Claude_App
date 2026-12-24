// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DraftField } from '@/components/DraftField'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const field = () => screen.getByLabelText<HTMLInputElement>('備註')
const type = (value: string) => fireEvent.change(field(), { target: { value } })

function setup(more: Partial<Parameters<typeof DraftField>[0]> = {}) {
  const onCommit = vi.fn()
  const props = { label: '備註', value: '原本', maxLength: 500, onCommit, ...more }
  const view = render(<DraftField {...props} />)
  return { onCommit, set: (p: object) => view.rerender(<DraftField {...props} {...p} />), ...view }
}

test('停止輸入 800ms 才送出，離開欄位時不重複送', () => {
  const { onCommit } = setup()
  field().focus()
  type('帶')
  vi.advanceTimersByTime(500)
  type('帶傘')
  vi.advanceTimersByTime(799)
  expect(onCommit).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(onCommit.mock.calls).toEqual([['帶傘']])
  fireEvent.blur(field())
  expect(onCommit).toHaveBeenCalledTimes(1)
})

test('打到一半收到家人的修改，打的字不會不見；沒在打字時才跟著變', () => {
  const { onCommit, set } = setup()
  set({ value: '家人改的' })
  expect(field().value).toBe('家人改的')
  field().focus()
  type('我正在打')
  set({ value: '家人又改了' })
  expect(field().value).toBe('我正在打')
  fireEvent.blur(field())
  expect(onCommit.mock.calls).toEqual([['我正在打']])
})

test('選字還沒完成時不送出', () => {
  const { onCommit } = setup()
  field().focus()
  fireEvent.compositionStart(field())
  type('ㄉㄞˋ')
  vi.advanceTimersByTime(5000)
  expect(onCommit).not.toHaveBeenCalled()
  type('帶')
  fireEvent.compositionEnd(field())
  vi.advanceTimersByTime(800)
  expect(onCommit.mock.calls).toEqual([['帶']])
})

test('必填欄位清空後離開，恢復原本的內容', () => {
  const { onCommit } = setup({ required: true })
  field().focus()
  type('  ')
  vi.advanceTimersByTime(800)
  fireEvent.blur(field())
  expect(onCommit).not.toHaveBeenCalled()
  expect(field().value).toBe('原本')
})

test('打到一半斷線：字留著，恢復連線後送出', () => {
  const { onCommit, set } = setup()
  field().focus()
  type('帶傘')
  set({ disabled: true })
  vi.advanceTimersByTime(5000)
  fireEvent.blur(field())
  expect(onCommit).not.toHaveBeenCalled()
  expect(field().value).toBe('帶傘')
  set({ disabled: false })
  expect(onCommit.mock.calls).toEqual([['帶傘']])
})

test('還沒送出就關掉卡片或切到別的 App，會立刻送出', () => {
  const first = setup()
  field().focus()
  type('帶傘')
  first.unmount()
  expect(first.onCommit.mock.calls).toEqual([['帶傘']])
  const second = setup()
  field().focus()
  type('帶水')
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(second.onCommit.mock.calls).toEqual([['帶水']])
})
