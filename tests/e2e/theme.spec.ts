import type { Page } from '@playwright/test'
import { addStops, card, expect, faint, makeTrip, openCard, openMore, settled, snowy, test } from './helpers'

const bar = (p: Page) => p.locator('meta[name="theme-color"]')
const theme = (p: Page) => p.evaluate(() => document.documentElement.dataset.theme)

test('跟手機一起變深；設定頁可以固定淺色或深色，重新打開還記得', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await a.emulateMedia({ colorScheme: 'light' })
  await a.goto('/settings')
  const choice = (name: string) => a.getByRole('radio', { name, exact: true })
  await expect(choice('跟手機')).toBeChecked()
  expect(await theme(a)).toBe('light')
  await a.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => theme(a)).toBe('dark')

  await choice('淺色').check()
  expect(await theme(a)).toBe('light')
  await a.reload()
  await expect(choice('淺色')).toBeChecked()
  expect(await theme(a)).toBe('light')
  await expect(bar(a)).toHaveAttribute('content', '#ffffff')

  await a.emulateMedia({ colorScheme: 'light' })
  await choice('深色').check()
  await a.reload()
  expect(await theme(a)).toBe('dark')
  await expect(bar(a)).toHaveAttribute('content', '#12151f')
})

test('深色時每一頁的字都看得清楚，狀態列也跟著變', async ({ phone }) => {
  const a = await phone()
  await a.emulateMedia({ colorScheme: 'light' })
  await makeTrip(a)
  await addStops(a, '安平古堡', '赤崁樓')
  const day = (await bar(a).getAttribute('content'))!
  await a.emulateMedia({ colorScheme: 'dark' })
  await expect(bar(a)).not.toHaveAttribute('content', day)
  await settled(a)
  const seen: Record<string, string[]> = {}
  const look = async (name: string) => {
    await settled(a)
    const bad = await faint(a)
    if (bad.length) seen[name] = bad
  }
  await look('一天')
  await openCard(a, '安平古堡')
  await openMore(card(a, '安平古堡'))
  await look('展開的地點')
  await a.getByRole('button', { name: '新增行程' }).click()
  await look('新增行程')
  await a.getByRole('dialog').getByRole('button', { name: '關閉' }).click()
  await a.getByRole('button', { name: '旅程', exact: true }).click()
  await a.getByRole('button', { name: '記一筆' }).click()
  await look('記一筆')
  await a.getByLabel('金額').fill('300')
  await a.getByLabel('買了什麼').fill('晚餐')
  await a.getByRole('button', { name: '存起來' }).click()
  for (const s of await a.locator('details summary').all()) await s.click()
  await look('旅程')
  await a.getByRole('button', { name: '看帳目' }).click()
  await look('帳目')
  for (const path of ['/', '/settings', '/new', '/past']) {
    await a.goto(path)
    await a.waitForLoadState('networkidle')
    await look(path)
  }
  expect(seen).toEqual({})
})

test('深色時住宿、票券、天氣和下雪也看得清楚', async ({ phone }) => {
  const a = await phone()
  await a.emulateMedia({ colorScheme: 'dark' })
  await snowy(a)
  expect(await faint(a)).toEqual([])
})
