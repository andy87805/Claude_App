import { addStops, expect, expectNoSideScroll, makeTrip, openDay, test } from './helpers'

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
  const xs = [await left('list'), await left('setup'), await left('who-tile')]
  expect(new Set(xs).size).toBe(3)
})
