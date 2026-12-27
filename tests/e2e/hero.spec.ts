import type { Page } from '@playwright/test'
import { expect, expectNoSideScroll, makeTrip, taiwan, test } from './helpers'

const clockTo = (p: Page, time: string) => p.clock.setFixedTime(new Date(`${taiwan(0)}T${time}:00+08:00`))
const places = (p: Page, q: string) => p.locator(q).evaluateAll((all) => all.map((e) => getComputedStyle(e).transform))
const ride = (p: Page) => p.locator('.ride')
const cat = (p: Page) => p.getByRole('button', { name: '讓貓咪翻跟斗' })
/** 狀態列可能看的三個地方 */
const bars = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content).concat(getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor))

test('首頁的地球：天空和狀態列跟著時間，標題不蓋到按鈕，沒有放家人；離開後底色恢復', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a, { name: '名稱很長很長很長很長的旅程', start: taiwan(6), end: taiwan(9), others: ['乙', '丙'] })
  for (const [time, sky, color] of [['06:00', 'dawn', 'rgb(185, 198, 255)'], ['12:00', 'day', 'rgb(143, 207, 255)'], ['17:30', 'dusk', 'rgb(154, 143, 230)'], ['23:00', 'night', 'rgb(111, 122, 196)']] as const) {
    await clockTo(a, time)
    await a.goto('/')
    await expect(ride(a)).toHaveAttribute('data-time', sky)
    const all = await bars(a)
    expect(all.slice(-2)).toEqual([color, color])
    // theme-color 只能有一個，多一個白的 iPhone 就會用白的
    expect(all.slice(0, -2)).toEqual([`#${color.match(/\d+/g)!.map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`])
  }
  await expect(ride(a)).toHaveAttribute('data-globe', 'solid')
  await expect(a.getByRole('heading', { level: 1, name: '出發吧！' })).toBeVisible()
  // 每個字各是一張貼紙，連白邊都不疊到旁邊的字
  await a.waitForTimeout(1500)
  const edges = await a.locator('.ride h1 .edge').evaluateAll((all) => all.map((e) => { const b = (e as SVGGraphicsElement).getBBox({ stroke: true }); return [b.x, b.x + b.width] as const }))
  expect(edges).toHaveLength(4)
  for (let i = 1; i < 4; i++) expect(edges[i]![0]).toBeGreaterThan(edges[i - 1]![1])
  await expect(ride(a)).not.toContainText(/乙|丙|再睡/)
  await expect(a.locator('.pin')).toHaveCount(6)
  const lands = await a.locator('.pin').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.land))
  expect(lands).toEqual(['TW', 'JP', 'US', 'FR', 'TH', 'AU']) // 一個國家一個
  await expectNoSideScroll(a)
  await a.getByRole('link', { name: '建立新旅程' }).click()
  await expect(a.getByLabel('旅程名稱')).toBeVisible()
  expect(await bars(a)).toEqual(['#ffffff', 'rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)'])
})

test('網頁一打開、程式還沒跑，就已經是晚上的天空', async ({ phone }) => {
  const a = await phone()
  await clockTo(a, '23:00')
  await a.route('**/_next/static/**/*.js*', (r) => r.abort())
  await a.goto('/')
  expect(await a.evaluate(() => document.documentElement.dataset.sky)).toBe('night')
  expect((await bars(a))[0]).toBe('#6f7ac4')
})

test('手指撥得動地球；點貓會翻跟斗；畫面不會歪掉', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(0), end: taiwan(2) })
  await a.goto('/')
  await expect(cat(a)).toBeVisible()
  await a.waitForTimeout(1900) // 進場
  const taipei = () => a.locator('.pin[data-land="TW"]').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e)
  await a.mouse.move(120, 330)
  await a.mouse.down()
  const before = await taipei()
  await a.mouse.move(210, 330, { steps: 6 })
  await expect.poll(taipei).toBeGreaterThan(before + 40)
  await a.mouse.up()

  const tilt = () => cat(a).evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).d)
  await expect.poll(tilt).toBeGreaterThan(0.5)
  await cat(a).click({ force: true }) // 它一直在飛
  await expect.poll(tilt, { intervals: [30] }).toBeLessThan(0) // 翻到肚子朝上
  await expect(a.getByText('喵！')).toHaveCount(1)
  await expect.poll(tilt).toBeGreaterThan(0.5)
  expect(await ride(a).evaluate((e) => e.scrollLeft)).toBe(0)
  await expect(a).toHaveURL(/\/$/)
})

test('手機設定減少動態效果時，地球擺好不動；捲走了也停下來', async ({ phone }) => {
  const [calm, a] = [await phone({ calm: true }), await phone({ height: 420 })]
  await makeTrip(calm)
  await calm.goto('/')
  await expect(calm.locator('.pin').first()).toBeVisible()
  const still = await places(calm, '.pin, .plane, .prop, .scarf')
  await calm.waitForTimeout(500)
  expect(await places(calm, '.pin, .plane, .prop, .scarf')).toEqual(still)

  await makeTrip(a)
  await a.goto('/')
  await expect(cat(a)).toBeVisible()
  await a.getByText('放到手機桌面').click()
  await a.evaluate(() => scrollTo(0, 9999))
  await expect(ride(a)).toHaveClass(/off/)
  const parked = await places(a, '.pin')
  await a.waitForTimeout(400)
  expect(await places(a, '.pin')).toEqual(parked)
  await a.evaluate(() => scrollTo(0, 0))
  await expect(ride(a)).not.toHaveClass(/off/)
})

test('手機畫不出立體的地球時，換成平的，其他照常', async ({ phone }) => {
  const a = await phone()
  await a.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl' ? null : real.call(this, kind as '2d', ...rest as [])
    } as typeof real
  })
  await makeTrip(a)
  await a.goto('/')
  await expect(ride(a)).toHaveAttribute('data-globe', 'flat')
  await expect(cat(a)).toBeVisible()
  await expect(a.locator('.ticket')).toBeVisible()
})
