// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Avatar } from '@/components/Avatar'
import { CatDriver, CatInCase, CatPlane } from '@/components/Cat'

afterEach(cleanup)

const pictures = (node: Element) => [...new Set([...node.querySelectorAll('image')].map((i) => i.getAttribute('href')!))]

test('貓用到的圖檔都在，離線時也有存', () => {
  const { container } = render(<><CatDriver /><CatInCase /><CatPlane /></>)
  const used = pictures(container)
  const sw = readFileSync('public/sw.js', 'utf8')
  expect(used).toHaveLength(7)
  expect(used.filter((p) => !existsSync(`public${p}`))).toEqual([])
  expect(used.filter((p) => !sw.includes(`'${p}'`))).toEqual([])
})

test('有圖的大頭貼像貼紙，沒圖的是圓形加第一個字', () => {
  const { container } = render(<><Avatar memberId="a" name="甲" src="data:image/png;base64,AA" /><Avatar memberId="b" name="乙" /></>)
  const [withPicture, without] = [...container.querySelectorAll('.avatar')]
  expect(withPicture!.classList.contains('photo')).toBe(true)
  expect(without!.classList.contains('photo')).toBe(false)
  expect(without!.textContent).toBe('乙')
})
