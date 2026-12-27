import type { Page } from '@playwright/test'
import { addStops, expect, expectNoSideScroll, makeTrip, openDay, taiwan, test, toDays } from './helpers'

const tile = (p: Page) => p.getByRole('region', { name: '天氣' })
const hero = (p: Page) => p.locator('.hero')
const setCity = async (p: Page, city: string) => {
  if (!(await p.getByLabel('城市').isVisible())) await openDay(p)
  await p.getByLabel('城市').fill(city)
  await p.getByLabel('城市').blur()
}

/** 第一天大雨，第二天晴天，第三天下雪，第四天起霧，之後多雲 */
const FORECAST = {
  daily: {
    time: Array.from({ length: 16 }, (_, i) => taiwan(i)),
    weather_code: [63, 0, 73, 45, ...Array(12).fill(3)],
    temperature_2m_max: [26.7, 30, 1, 12, ...Array(12).fill(22)],
    temperature_2m_min: [20.6, 24, -5, 8, ...Array(12).fill(18)],
    precipitation_probability_max: [70, 5, 40, 20, ...Array(12).fill(10)],
  },
}

/** 攔截天氣服務，回傳收到的網址 */
async function serve(p: Page, answer: { forecast?: unknown; status?: number; places?: unknown } = {}) {
  const asked: URL[] = []
  await p.context().route(/open-meteo\.com/, (r) => {
    const url = new URL(r.request().url())
    asked.push(url)
    const body = url.hostname.startsWith('geocoding') ? { results: answer.places } : (answer.forecast ?? FORECAST)
    return r.fulfill({ status: answer.status ?? 200, json: body, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}

for (const calm of [false, true]) {
  test(`填了城市就有天氣，下雨天場景會變${calm ? '（減少動態效果）' : ''}`, async ({ phone }) => {
    const a = await phone({ width: 360, calm })
    const asked = await serve(a)
    await makeTrip(a, { start: taiwan(0), end: taiwan(3) })
    await expect(tile(a)).toContainText('填上城市')
    await setCity(a, '台南')
    await expect(tile(a)).toContainText('27° / 21°')
    await expect(tile(a)).toContainText('降雨 70%')
    await expect(tile(a)).toContainText('台南')
    await expect(hero(a)).toHaveAttribute('data-sky', 'rain')
    await expect(tile(a).getByRole('link')).toHaveCount(0)
    await expectNoSideScroll(a)

    // 第 2 天沒填城市，沿用台南
    await a.getByRole('button', { name: /^第 2 天/ }).click()
    await expect(tile(a)).toContainText('30° / 24°')
    await expect(tile(a)).toContainText('沿用台南')
    await expect(hero(a)).toHaveAttribute('data-sky', 'sun')
    await a.getByRole('button', { name: /^第 3 天/ }).click()
    await expect(tile(a)).toContainText('1° / -5°')
    await expect(tile(a)).toContainText('降水 40%')
    await expect(hero(a)).toHaveAttribute('data-sky', 'snow')
    await a.getByRole('button', { name: /^第 4 天/ }).click()
    await expect(hero(a)).toHaveAttribute('data-sky', 'fog')

    // 3 小時內重開不再查
    await a.reload()
    await toDays(a)
    await expect(tile(a)).toContainText('27° / 21°')
    expect(asked).toHaveLength(1)
    expect(Object.fromEntries(asked[0]!.searchParams)).toMatchObject({ latitude: '22.99', longitude: '120.21', timezone: 'Asia/Taipei' })
  })
}

test('太遠的日期還沒有預報，過去的日子不查', async ({ phone }) => {
  const a = await phone()
  const asked = await serve(a)
  await makeTrip(a, { start: taiwan(60), end: taiwan(61) })
  await setCity(a, '台南')
  await expect(tile(a)).toContainText('出發前 16 天會有預報')
  await expect(hero(a)).toHaveAttribute('data-sky', 'sun')
  const b = await phone()
  const askedPast = await serve(b)
  await makeTrip(b, { start: taiwan(-3), end: taiwan(-2) })
  await setCity(b, '台南')
  await expect(tile(b)).toContainText('這天已經過去了')
  expect(askedPast).toHaveLength(0)
  expect(asked).toHaveLength(0)
})

test('查不到天氣時照樣能用；有舊資料就顯示並標時間', async ({ phone }) => {
  const a = await phone()
  await serve(a, { status: 429 })
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await setCity(a, '台南')
  await expect(tile(a)).toContainText('現在查不到天氣')
  await expect(tile(a)).not.toContainText(/NaN|undefined|°/)
  await addStops(a, '安平古堡')
  await a.evaluate((time) => localStorage.setItem('weather:22.99,120.21', JSON.stringify({ at: new Date(Date.now() - 5 * 3600_000).toISOString(), days: [{ date: time, sky: 'cloud', high: 25, low: 19, rain: null }] })), taiwan(0))
  await a.reload()
  await toDays(a)
  await expect(tile(a)).toContainText('25° / 19°')
  await expect(tile(a)).toContainText('更新')
  await expect(tile(a)).not.toContainText('降雨')
})

test('找不到的城市請家人換個寫法，找得到的外國城市照查', async ({ phone }) => {
  const a = await phone()
  const asked = await serve(a, { places: undefined })
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await setCity(a, '某某村')
  await expect(tile(a)).toContainText('找不到「某某村」')
  expect(asked[0]!.searchParams.get('countryCode')).toBe('TW')
  await serve(a, { places: [{ name: '玉井', latitude: 23.123, longitude: 120.46 }] })
  await setCity(a, '玉井老街')
  await expect(tile(a)).toContainText('27° / 21°')
  await expect(tile(a)).toContainText('玉井')
})

test('會下雨的話，打包頁提醒帶雨具', async ({ phone }) => {
  const a = await phone()
  await serve(a)
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await setCity(a, '台南')
  await expect(tile(a)).toContainText('降雨 70%')
  await a.getByRole('button', { name: '打包', exact: true }).click()
  await a.getByRole('button', { name: '第 1 天會下雨，加入雨傘' }).click()
  await expect(a.getByRole('checkbox', { name: '雨傘' })).toContainText('第 1 天會下雨')
  await expect(a.getByRole('checkbox', { name: '證件' })).not.toContainText('下雨')
  await expect(a.getByRole('button', { name: /加入雨傘/ })).toHaveCount(0)
})

test('離線時顯示存下來的天氣', async ({ phone }) => {
  const a = await phone()
  await serve(a)
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await setCity(a, '台南')
  await expect(tile(a)).toContainText('27° / 21°')
  await a.context().setOffline(true)
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect(tile(a)).toContainText('30° / 24°')
})

test('沒填城市時跟著住宿；最後一天看昨晚的', async ({ phone }) => {
  const a = await phone({ width: 360 })
  const asked = await serve(a)
  await a.context().route(/nominatim\.openstreetmap\.org/, (r) => r.fulfill({ json: [{ name: '海邊旅店', display_name: '海邊旅店, 某鎮, 屏東縣, 臺灣', lat: '22.05', lon: '120.75', importance: 0.4 }], headers: { 'access-control-allow-origin': '*' } }))
  await makeTrip(a, { start: taiwan(0), end: taiwan(1) })
  await expect(tile(a)).toContainText('加上住宿')
  await a.getByRole('button', { name: '新增住宿' }).click()
  const form = a.getByRole('dialog', { name: '新增住宿' })
  await form.getByLabel('飯店名稱').fill('海邊旅店')
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  const box = a.getByRole('dialog', { name: '「海邊旅店」在哪裡？' })
  await box.getByRole('list', { name: '搜尋結果' }).getByRole('button').first().click({ timeout: 15_000 })
  await box.getByRole('button', { name: '加入住宿' }).click()
  await expect(tile(a)).toContainText('27° / 21°')
  await expect(tile(a)).toContainText('跟著今晚的住宿')
  await expectNoSideScroll(a)
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect(tile(a)).toContainText('跟著昨晚的住宿')
  expect(asked).toHaveLength(1)
  expect(asked[0]!.searchParams.get('latitude')).toBe('22.05')
  // 自己填的優先
  await setCity(a, '台南')
  await expect(tile(a)).toContainText('台南')
  await expect(tile(a)).not.toContainText('住宿')
})
