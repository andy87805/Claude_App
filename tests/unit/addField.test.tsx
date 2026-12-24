// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AddField } from '@/components/trip/AddField'

afterEach(cleanup)

function setup() {
  const onAdd = vi.fn()
  render(<AddField label="加一個地點" placeholder="例如：安平古堡" onAdd={onAdd} disabled={false} />)
  return { onAdd, input: screen.getByLabelText<HTMLInputElement>('加一個地點') }
}

test('注音選字中按 Enter 不送出，選完字再按才送出', () => {
  const { onAdd, input } = setup()
  fireEvent.change(input, { target: { value: '安平ㄍㄨ' } })
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 }) // Safari 在選字結束後才送出這個
  expect(onAdd).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: ' 安平古堡 ' } })
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 })
  expect(onAdd.mock.calls).toEqual([['安平古堡']])
  expect(input.value).toBe('')
})

test('只輸入空白不送出', () => {
  const { onAdd, input } = setup()
  fireEvent.change(input, { target: { value: ' 　 ' } })
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 })
  fireEvent.click(screen.getByRole('button', { name: '加入' }))
  expect(onAdd).not.toHaveBeenCalled()
})
