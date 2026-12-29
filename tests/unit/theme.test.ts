import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { night } from '@/lib/theme'

test('晚上的天空很深，但看得出原本是哪個顏色', () => {
  expect(night('#ffffff')).toBe('#3a3d49')
  expect(night('#000000')).toBe('#111420')
  const [r, , b] = [1, 3, 5].map((i) => parseInt(night('#ff0000').slice(i, i + 2), 16))
  expect(r).toBeGreaterThan(b!)
})

test('樣式表沒有寫壞的顏色，深色有的每一個淺色也都有', () => {
  const css = readFileSync('src/app/globals.css', 'utf8')
  expect(css.match(/var\(--[a-z-]+\)[\w#]/g)).toBeNull()
  const names = (start: string) => [...css.slice(css.indexOf(start), css.indexOf('\n}', css.indexOf(start))).matchAll(/^ {2}(--[a-z-]+):/gm)].map((m) => m[1])
  const light = names(':root {')
  expect(names("[data-theme='dark'] {").filter((n) => !light.includes(n))).toEqual([])
})
