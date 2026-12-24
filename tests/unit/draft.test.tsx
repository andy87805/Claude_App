// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { DraftField } from '@/components/DraftField'
import type { SaveResult } from '@/lib/tripStore'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const field = () => screen.getByLabelText<HTMLInputElement>('備註')
const type = (value: string) => fireEvent.change(field(), { target: { value } })
/** 分段前進，讓畫面像真的一樣在中途更新 */
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 50) await act(() => vi.advanceTimersByTimeAsync(Math.min(50, left)))
}
const KEY = 'draft:t:stop:a:note'

/** 像真的旅程一樣：送出時畫面先變，失敗時退回 */
function setup(more: Partial<Parameters<typeof DraftField>[0]> = {}, results: SaveResult[] = []) {
  const sent: string[] = []
  let setValue!: (v: string) => void
  let setMore!: (p: object) => void
  let setOpen!: (v: boolean) => void
  function Host() {
    const [value, set] = useState('原本')
    const [props, setProps] = useState<object>(more)
    const [open, show] = useState(true)
    setValue = (v) => act(() => set(v))
    setMore = (p) => act(() => setProps((old) => ({ ...old, ...p })))
    setOpen = (v) => act(() => show(v))
    const onCommit = async (next: string) => {
      sent.push(next)
      set(next)
      const result = results.shift() ?? 'saved'
      await new Promise((r) => setTimeout(r, 100))
      if (result !== 'saved') set(value)
      return result
    }
    return open ? <DraftField label="備註" value={value} maxLength={500} draftKey={KEY} onCommit={onCommit} {...props} /> : null
  }
  render(<Host />)
  return { sent, family: (v: string) => setValue(v), set: (p: object) => setMore(p), open: (v: boolean) => setOpen(v) }
}

test('停止輸入 800ms 才送出，離開欄位時不重複送', async () => {
  const { sent } = setup()
  field().focus()
  type('帶')
  await wait(500)
  type('帶傘 ')
  await wait(799)
  expect(sent).toEqual([])
  await wait(1)
  expect(sent).toEqual(['帶傘'])
  expect(field().value).toBe('帶傘 ') // 還在打字，不要動到游標前的空白
  fireEvent.blur(field())
  await wait(1000)
  expect(sent).toHaveLength(1)
  expect(field().value).toBe('帶傘')
  expect(localStorage.getItem(KEY)).toBeNull()
})

test('沒有打到一半的字時，家人的修改會馬上顯示，就算游標還在欄位裡', async () => {
  const { sent, family } = setup()
  family('家人改的')
  expect(field().value).toBe('家人改的')
  field().focus()
  type('帶傘')
  await wait(2000)
  family('帶傘，訂位電話 06-1234')
  expect(field().value).toBe('帶傘，訂位電話 06-1234')
  type('帶傘，訂位電話 06-1234。')
  await wait(800)
  expect(sent).toEqual(['帶傘', '帶傘，訂位電話 06-1234。'])
})

test('兩個人同時改同一格：字不會不見，也不會蓋掉家人的，讓人選', async () => {
  const { sent, family } = setup()
  field().focus()
  type('我正在打')
  family('家人打的')
  expect(field().value).toBe('我正在打')
  await wait(3000)
  fireEvent.blur(field())
  expect(sent).toEqual([])
  expect(screen.getByRole('alert').textContent).toContain('家人打的')
  fireEvent.click(screen.getByRole('button', { name: '用我的' }))
  await wait(200)
  expect(sent).toEqual(['我正在打'])
  expect(screen.queryByRole('alert')).toBeNull()

  field().focus()
  type('我又改了')
  family('家人又改了')
  fireEvent.click(screen.getByRole('button', { name: '用家人的' }))
  await wait(1000)
  expect(sent).toHaveLength(1)
  expect(field().value).toBe('家人又改了')
  expect(localStorage.getItem(KEY)).toBeNull()
})

test('沒存到時字會留著，離開欄位時再送一次', async () => {
  const { sent } = setup({}, ['retry'])
  field().focus()
  type('帶傘')
  await wait(1000)
  expect(field().value).toBe('帶傘')
  expect(screen.getByText('還沒存到，會再試一次')).toBeTruthy()
  fireEvent.blur(field())
  await wait(200)
  expect(sent).toEqual(['帶傘', '帶傘'])
  expect(field().value).toBe('帶傘')
  expect(screen.queryByText('還沒存到，會再試一次')).toBeNull()
})

test('送出途中又打了字，結果沒存到：新打的字不會被當成和家人衝突', async () => {
  const { sent } = setup({}, ['retry'])
  field().focus()
  type('帶傘')
  await wait(850)
  type('帶傘和水')
  await wait(2000)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(sent).toEqual(['帶傘', '帶傘和水'])
  expect(field().value).toBe('帶傘和水')
})

test('伺服器不接受時恢復原本的內容，不會一直重送', async () => {
  const { sent } = setup({}, ['rejected'])
  field().focus()
  type('帶傘')
  await wait(1000)
  fireEvent.blur(field())
  await wait(1000)
  expect(sent).toHaveLength(1)
  expect(field().value).toBe('原本')
  expect(localStorage.getItem(KEY)).toBeNull()
})

test('選字還沒完成時不送出，切到別的 App 也一樣', async () => {
  const { sent } = setup()
  field().focus()
  fireEvent.compositionStart(field())
  type('ㄉㄞˋ')
  await wait(5000)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(sent).toEqual([])
  expect(localStorage.getItem(KEY)).toBeNull()
  type('帶')
  fireEvent.compositionEnd(field())
  await wait(800)
  expect(sent).toEqual(['帶'])
})

test('必填欄位清空後離開，恢復原本的內容', async () => {
  const { sent } = setup({ required: true })
  field().focus()
  type('  ')
  await wait(800)
  fireEvent.blur(field())
  expect(sent).toEqual([])
  expect(field().value).toBe('原本')
})

test('打到一半斷線：字留著，恢復連線後送出', async () => {
  const { sent, set } = setup()
  field().focus()
  type('帶傘')
  set({ disabled: true })
  await wait(5000)
  fireEvent.blur(field())
  expect(sent).toEqual([])
  expect(field().value).toBe('帶傘')
  set({ disabled: false })
  await wait(800)
  expect(sent).toEqual(['帶傘'])
})

test('斷線時關掉卡片，再打開字還在；連線後送出', async () => {
  const { sent, set, open } = setup()
  type('帶傘')
  set({ disabled: true })
  open(false)
  open(true)
  expect(field().value).toBe('帶傘')
  set({ disabled: false })
  await wait(800)
  expect(sent).toEqual(['帶傘'])
})

test('還沒送出就關掉卡片或切到別的 App，會立刻送出', async () => {
  const first = setup()
  field().focus()
  type('帶傘')
  first.open(false)
  expect(first.sent).toEqual(['帶傘'])
  cleanup()
  localStorage.clear()
  const second = setup()
  field().focus()
  type('帶水')
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(second.sent).toEqual(['帶水'])
})
