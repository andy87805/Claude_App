import type { Page } from '@playwright/test'
import { addStops, card, expect, expectNoSideScroll, makeTrip, settled, taiwan, test } from './helpers'

const ready = (p: Page) => p.getByRole('region', { name: /^出發前檢查/ })
const sky = (p: Page) => p.getByRole('region', { name: '天氣' })

test('出發前檢查：列出還缺的，點了直接去補，補好就少一項', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await a.context().route(/nominatim\.openstreetmap\.org/, (r) => r.fulfill({ json: [{ name: '海邊旅店', display_name: '海邊旅店, 某鎮, 屏東縣, 臺灣', lat: '22.05', lon: '120.75', importance: 0.4 }], headers: { 'access-control-allow-origin': '*' } }))
  await makeTrip(a, { whole: true, start: taiwan(3), end: taiwan(4) })
  await expect(ready(a)).toContainText('還有 3 天出發')
  await expect(ready(a)).toContainText('還有 3 項')
  await expectNoSideScroll(a)

  // 沒住宿的晚上：直接加，那個晚上就不用再列
  await ready(a).getByRole('button', { name: '1 個晚上還沒有住宿' }).click()
  await ready(a).getByRole('button', { name: /加住宿$/ }).click()
  const form = a.getByRole('dialog', { name: '新增住宿' })
  await form.getByLabel('飯店名稱').fill('海邊旅店')
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  await a.getByRole('button', { name: '只加名稱' }).click()
  await expect(ready(a)).not.toContainText('晚上還沒有住宿')

  await ready(a).getByRole('button', { name: '1 間住宿沒有地圖位置' }).click()
  await ready(a).getByRole('button', { name: '海邊旅店，標位置' }).click()
  const box = a.getByRole('dialog', { name: '「海邊旅店」在哪裡？' })
  await box.getByRole('list', { name: '搜尋結果' }).getByRole('button').first().click({ timeout: 15_000 })
  await box.getByRole('button', { name: '放在這裡' }).click()
  await expect(ready(a)).not.toContainText('地圖位置')

  await ready(a).getByRole('button', { name: '1 間住宿的付款還沒確認' }).click()
  await ready(a).getByRole('button', { name: '海邊旅店，改付款' }).click()
  const edit = a.getByRole('dialog', { name: '修改住宿' })
  await edit.getByLabel('付款').selectOption({ label: '已付款' })
  await edit.getByRole('button', { name: '存起來' }).click()
  await expect(ready(a)).not.toContainText('付款')

  await ready(a).getByRole('button', { name: /樣沒裝/ }).click()
  await expect(a.locator('.luggage')).toBeVisible()
  await a.getByRole('button', { name: '旅程', exact: true }).click()
  await ready(a).getByRole('button', { name: '2 天還沒排行程' }).click()
  await ready(a).getByRole('button', { name: /，排行程$/ }).first().click()
  await expect(a.getByRole('button', { name: '新增行程' })).toBeVisible()
})

test('旅程開始後不再顯示出發前檢查', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await a.getByRole('button', { name: '旅程', exact: true }).click()
  await expect(a.getByRole('region', { name: '記帳分帳' })).toBeVisible()
  await expect(ready(a)).toHaveCount(0)
})

test('旅行當天一打開，不用捲就看得到第一個行程；住宿在行程下面', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await addStops(a, '安平古堡', '赤崁樓')
  await a.reload()
  await expect(card(a, '安平古堡')).toBeVisible()
  await settled(a)
  const [first, dock, list, stays] = await Promise.all([card(a, '安平古堡'), a.locator('.days'), a.locator('.list'), a.locator('.stays')].map(async (l) => (await l.boundingBox())!))
  expect(first!.y + first!.height).toBeLessThanOrEqual(dock!.y)
  expect(stays!.y).toBeGreaterThan(list!.y)
})

test('每小時的天氣和積雪；沒位置的住宿可以直接標', async ({ phone }) => {
  const a = await phone({ width: 360 })
  const days = [taiwan(0), taiwan(1)]
  await a.context().route(/open-meteo\.com/, (r) => r.fulfill({
    json: {
      daily: { time: days, weather_code: [73, 73], temperature_2m_max: [1, 2], temperature_2m_min: [-7, -5], precipitation_probability_max: [80, 90], snowfall_sum: [12.4, 0.3] },
      hourly: {
        time: days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`)),
        weather_code: Array(48).fill(73), temperature_2m: Array.from({ length: 48 }, (_, i) => (i % 24) - 20), precipitation_probability: Array(48).fill(60), snowfall: Array.from({ length: 48 }, (_, i) => (i === 32 ? 1.2 : 0)),
      },
    },
    headers: { 'access-control-allow-origin': '*' },
  }))
  await makeTrip(a, { start: days[0]!, end: days[1]! })
  await a.getByRole('button', { name: '新增住宿' }).click()
  const form = a.getByRole('dialog', { name: '新增住宿' })
  await form.getByLabel('飯店名稱').fill('雪地旅館')
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  await a.getByRole('button', { name: '只加名稱' }).click()
  await expect(sky(a)).toContainText('「雪地旅館」還沒有地圖位置')
  await sky(a).getByRole('button', { name: '標位置' }).click()
  await a.getByRole('dialog', { name: '「雪地旅館」在哪裡？' }).getByRole('button', { name: '關閉' }).click()

  await a.getByRole('button', { name: '當天設定' }).click()
  await a.getByLabel('城市').fill('台南')
  await a.getByLabel('城市').blur()
  await expect(sky(a)).toContainText('會積雪 12 公分')
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect(sky(a)).not.toContainText('積雪')
  await sky(a).getByRole('button', { name: '每小時' }).click()
  const hours = sky(a).getByRole('list', { name: '每小時的天氣' })
  await expect(hours.getByRole('listitem')).toHaveCount(24)
  await expect(hours.getByRole('listitem').nth(8)).toContainText('08:00')
  await expect(hours.getByRole('listitem').nth(8)).toContainText('1.2 公分')
  await expect(hours.getByRole('listitem').nth(6)).toBeInViewport()
  await expect(hours.getByRole('listitem').nth(2)).not.toBeInViewport()
  await expectNoSideScroll(a)
  await sky(a).getByRole('button', { name: '收起' }).click()
  await expect(hours).toHaveCount(0)
})
