import type { Page } from '@playwright/test'
import { expect, expectNoSideScroll, makeTrip, taiwan, test } from './helpers'

const clockTo = (p: Page, time: string) => p.clock.setFixedTime(new Date(`${taiwan(0)}T${time}:00+08:00`))
const places = (p: Page, q: string) => p.locator(q).evaluateAll((all) => all.map((e) => getComputedStyle(e).transform))
/** 每個窗戶都在風景裡面，沒有被切掉 */
const inside = (p: Page) => p.locator('.window').evaluateAll((all) => {
  const r = document.querySelector('.ride')!.getBoundingClientRect()
  return all.length > 0 && all.every((e) => { const b = e.getBoundingClientRect(); return b.left >= r.left && b.right <= r.right && b.top >= r.top && b.bottom <= r.bottom })
})
/** 風景沒有被瀏覽器偷偷捲歪 */
const straight = (p: Page) => p.locator('.ride').evaluate((e) => e.scrollLeft)

test('首頁的風景：天空跟著時間，全家都坐在巴士上，車身寫下一趟；離開後底色恢復', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a, { name: '名稱很長很長很長很長的旅程', start: taiwan(6), end: taiwan(9), others: ['乙', '丙', '丁', '戊', '己', '庚', '辛', '壬'] })
  const ride = a.locator('.ride')
  for (const [time, sky] of [['06:00', 'dawn'], ['12:00', 'day'], ['17:30', 'dusk'], ['23:00', 'night']] as const) {
    await clockTo(a, time)
    await a.goto('/')
    await expect(ride).toHaveAttribute('data-time', sky)
  }
  await expect(a.locator('.window:not(.empty)')).toHaveCount(9)
  const led = a.locator('.led')
  await expect(led).toContainText('再睡 6 晚')
  // 名稱再長，幾晚也不會被擠出去
  expect(await led.evaluate((e) => e.querySelector('b')!.getBoundingClientRect().right <= e.getBoundingClientRect().right)).toBe(true)
  await expect(led.getByRole('img', { name: '台灣', includeHidden: true })).toHaveCount(1)
  await expect(a.locator('.sight')).toHaveCount(3)
  await a.waitForTimeout(2500)
  expect(await inside(a)).toBe(true)
  await expectNoSideScroll(a)
  const under = () => a.evaluate(() => document.documentElement.style.background)
  expect(await under()).not.toBe('')
  await a.getByRole('link', { name: '建立新旅程' }).click()
  await expect(a.getByLabel('旅程名稱')).toBeVisible()
  expect(await under()).toBe('')
})

test('按住風景會加速，放開慢下來；點貓會跳；點家人會寫出名字；畫面不會歪掉', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(0), end: taiwan(2) })
  await a.goto('/')
  await expect(a.locator('.led')).toContainText('第 1 天')
  const rush = () => a.locator('.ride').evaluate((e) => Number(e.style.getPropertyValue('--rush')))
  await expect.poll(rush).toBe(0)
  await a.mouse.move(20, 110)
  await a.mouse.down()
  await expect.poll(rush).toBeGreaterThan(0.8)
  await a.mouse.up()
  await expect.poll(rush).toBe(0)

  const cat = a.getByRole('button', { name: '讓貓咪跳一下' })
  const top = async () => (await cat.boundingBox())!.y
  const ground = await top()
  await cat.click()
  await expect.poll(top, { intervals: [30] }).toBeLessThan(ground - 30)
  await expect(a.getByText('喵！')).toHaveCount(1)
  await expect.poll(top).toBeGreaterThan(ground - 3)
  expect(await straight(a)).toBe(0)

  const second = a.locator('.window').nth(1)
  const label = () => second.evaluate((e) => [getComputedStyle(e, '::after').content, Number(getComputedStyle(e, '::after').opacity)])
  expect(await label()).toEqual(['"乙"', 0])
  const box = (await second.boundingBox())!
  await a.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(async () => (await label())[1]).toBe(1)
  await expect.poll(async () => (await label())[1]).toBe(0)
  await expect(a).toHaveURL(/\/$/)
})

test('手機設定減少動態效果時，風景擺好不動；捲走了也停下來', async ({ phone }) => {
  const [calm, a] = [await phone({ calm: true }), await phone({ height: 420 })]
  await makeTrip(calm)
  await calm.goto('/')
  await expect(calm.locator('.window:not(.empty)')).toHaveCount(3)
  const still = await places(calm, '.bus, [data-body], .strip, .cloud, .sight, .window > span')
  await calm.waitForTimeout(500)
  expect(await places(calm, '.bus, [data-body], .strip, .cloud, .sight, .window > span')).toEqual(still)
  expect(await inside(calm)).toBe(true)

  await makeTrip(a)
  await a.goto('/')
  await expect(a.locator('.window:not(.empty)')).toHaveCount(3)
  await a.getByText('放到手機桌面').click()
  await a.evaluate(() => scrollTo(0, 9999))
  await expect(a.locator('.ride')).toHaveClass(/off/)
  const parked = await places(a, '.strip')
  await a.waitForTimeout(400)
  expect(await places(a, '.strip')).toEqual(parked)
  await a.evaluate(() => scrollTo(0, 0))
  await expect(a.locator('.ride')).not.toHaveClass(/off/)
})
