import { addStops, card, expect, expectNoSideScroll, makeTrip, openCard, openDay, order, setLeg, test } from './helpers'

const EIGHT = ['乙', '丙', '丁', '戊', '己', '庚', '辛']

for (const [width, others] of [[360, EIGHT], [390, [...EIGHT, '壬', '癸']], [1280, [...EIGHT, '壬', '癸']]] as const) {
  test(`${width} 寬度放得下 ${others.length + 1} 位家人`, async ({ phone }) => {
    const a = await phone({ width })
    await makeTrip(a, { others: [...others] })
    await addStops(a, '安平古堡', '國立海洋生物博物館')
    await expectNoSideScroll(a)
    const faces = a.getByRole('list', { name: '成員' }).getByRole('listitem')
    await expect(faces).toHaveCount(others.length + 1)
    for (const box of await Promise.all((await faces.all()).map((f) => f.boundingBox()))) {
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    }
  })
}

test('旅程名稱和當天標題都是 40 個字時不破版，完整標題看得到', async ({ phone }) => {
  const long = '一二三四五六七八九十'.repeat(4)
  const a = await phone({ width: 360 })
  await makeTrip(a, { name: long })
  await openDay(a)
  await a.getByLabel('當天標題').fill(long)
  await a.getByLabel('當天標題').blur()
  await expect(a.getByRole('heading', { level: 2, name: long })).toBeVisible()
  await expect(a.locator('.board .big .cell')).toHaveCount(10)
  await expectNoSideScroll(a)
})

test('30 天的旅程，選到的那天一定看得到', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a, { end: '2027-03-11' })
  const last = a.getByRole('button', { name: /^第 30 天/ })
  await expect(a.getByRole('button', { name: /^第 1 天/ })).toBeInViewport()
  await expect(last).not.toBeInViewport()
  await last.click()
  await expect(last).toHaveAttribute('aria-current', 'date')
  await expect(last).toBeInViewport({ ratio: 1 })
  await expect(a.getByRole('heading', { level: 2, name: '第 30 天' })).toBeVisible()
  await expectNoSideScroll(a)
})

test('寬螢幕分成三欄', async ({ phone }) => {
  const a = await phone({ width: 1280 })
  await makeTrip(a)
  const left = async (name: string) => Math.round((await a.locator(`.grid > .${name}`).boundingBox())!.x)
  const xs = [await left('list'), await left('hero'), await left('who-tile')]
  expect(new Set(xs).size).toBe(3)
})

test('主角卡顯示第一站，按貓不會改到行程', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  const hero = a.locator('.hero')
  await expect(hero).toContainText('這天還沒有地點')
  await expect(hero).toContainText(/還有 \d+ 天出發/)
  await addStops(a, '安平古堡', '赤崁樓')
  await expect(hero.getByTestId('next')).toHaveText('安平古堡')
  await expect(hero).toContainText('09:00')
  const before = await order(a)
  await hero.getByRole('button', { name: '摸摸布偶貓' }).click()
  expect(await order(a)).toEqual(before)
  await card(a, '安平古堡').getByRole('button', { name: /移動/ }).press('ArrowDown')
  await expect(hero.getByTestId('next')).toHaveText('赤崁樓')
})

test('旅程當天，主角卡換成接下來要去的那一站', async ({ phone }) => {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
  const a = await phone()
  await makeTrip(a, { start: today, end: today })
  await openDay(a)
  await a.getByLabel('出發時間').fill('00:00')
  await a.getByLabel('出發時間').blur()
  await addStops(a, '安平古堡', '赤崁樓')
  await setLeg(a, '赤崁樓', 30)
  await openCard(a, '安平古堡')
  await card(a, '安平古堡').getByLabel('停留').selectOption({ label: '不停留' }) // 00:00 就離開，一定已經過了
  await expect(a.locator('.hero').getByTestId('next')).toHaveText('赤崁樓')
  await expect(a.locator('.hero')).toContainText('開車 30 分')
})

test('路線卡照順序編號，按了會打開那一站', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await expect(a.locator('.route')).toHaveCount(0)
  await addStops(a, '安平古堡', '赤崁樓', '花園夜市')
  const pins = a.locator('.route').getByRole('button')
  await expect(pins).toHaveCount(3)
  expect(await pins.evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')))).toEqual(['第 1 站 安平古堡', '第 2 站 赤崁樓', '第 3 站 花園夜市'])
  await expect(a.locator('.route')).toContainText('還有 2 段沒填時間')
  await pins.nth(1).click()
  await expect(card(a, '赤崁樓').getByLabel('備註')).toBeInViewport()
  await card(a, '赤崁樓').getByRole('button', { name: /移動/ }).press('ArrowUp')
  await expect(pins.first()).toHaveAttribute('aria-label', '第 1 站 赤崁樓')
})

test('一天 15 站時，每一站都按得到', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a)
  const names = Array.from({ length: 15 }, (_, i) => `景點${i + 1}`)
  await addStops(a, ...names)
  const pins = a.locator('.route').getByRole('button')
  await expect(pins).toHaveCount(15)
  await expectNoSideScroll(a)
  for (const i of [0, 7, 14]) {
    await pins.nth(i).click()
    await expect(card(a, names[i]!).getByLabel('備註')).toBeVisible()
  }
})
