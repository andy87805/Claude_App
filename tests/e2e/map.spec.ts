import type { Page } from '@playwright/test'
import { addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, order, taiwan, test } from './helpers'

const PLACES: Record<string, [number, number]> = { 安平古堡: [23.0016, 120.1606], 赤崁樓: [22.9975, 120.2025], 花園夜市: [23.0115, 120.2] }
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPr/HwAEOQKAZ1x9AAAAAABJRU5ErkJggg==', 'base64')

/** 攔截地圖和地點查詢，回傳查過的名稱 */
async function serve(p: Page) {
  const asked: string[] = []
  await p.context().route(/openstreetmap\.org/, (r) => {
    const url = new URL(r.request().url())
    if (url.hostname.startsWith('tile')) return r.fulfill({ contentType: 'image/png', body: TILE })
    const q = url.searchParams.get('q')!
    asked.push(q)
    const at = PLACES[q]
    const json = at ? [{ name: q, lat: String(at[0]), lon: String(at[1]), importance: 0.3, display_name: `${q}, 中西區, 臺南市, 700, 臺灣` }] : []
    return r.fulfill({ json, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}
const route = (p: Page) => p.getByRole('region', { name: '今天路線' })
const pins = (p: Page) => route(p).getByRole('link', { name: /^第 \d+ 站/ })
const labels = (p: Page) => pins(p).evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')!.split('，')[0]).sort())

test('景點顯示在地圖的實際位置，點了開 Google 地圖；家人直接看到，不用再查', async ({ phone }) => {
  const [a, b] = [await phone(), await phone({ width: 1280, height: 900 })]
  const [asked, askedB] = [await serve(a), await serve(b)]
  const { family } = await makeTrip(a, { name: '台南行' })
  await expect(route(a)).toHaveCount(0)
  await addStops(a, '安平古堡', '赤崁樓', '花園夜市')
  await expect(pins(a)).toHaveCount(3, { timeout: 15_000 })
  expect(await labels(a)).toEqual(['第 1 站 安平古堡', '第 2 站 赤崁樓', '第 3 站 花園夜市'])
  expect([...asked].sort()).toEqual(Object.keys(PLACES).sort())
  // 花園夜市在赤崁樓北邊，安平古堡在西邊
  const at = async (name: RegExp) => (await route(a).getByRole('link', { name }).boundingBox())!
  const [fort, tower, market] = [await at(/安平/), await at(/赤崁/), await at(/花園/)]
  expect(fort.x).toBeLessThan(tower.x - 40)
  expect(market.y).toBeLessThan(tower.y - 20)

  const link = pins(a).first()
  await expect(link).toHaveAttribute('target', '_blank')
  expect(new URL((await link.getAttribute('href'))!).searchParams.get('query')).toBe('安平古堡')
  await a.context().route(/google\.com/, (r) => r.fulfill({ body: 'ok' }))
  const [opened] = await Promise.all([a.waitForEvent('popup'), link.click()])
  expect(opened.url()).toContain('google.com/maps/search')
  await expectNoSideScroll(a)

  await joinAs(b, family, '乙')
  await expect(pins(b)).toHaveCount(3)
  await b.waitForTimeout(1500)
  expect(askedB).toEqual([])
  // 換順序、改名，圖釘跟著變
  await card(a, '赤崁樓').getByRole('button', { name: /移動/ }).press('ArrowUp')
  await expect.poll(() => labels(b)).toEqual(['第 1 站 赤崁樓', '第 2 站 安平古堡', '第 3 站 花園夜市'])
  await openCard(a, '花園夜市')
  await card(a, '花園夜市').getByLabel('名稱').fill('外婆家')
  await card(a, '花園夜市').getByLabel('名稱').blur()
  await expect(pins(b)).toHaveCount(2)
  await expect(route(a)).toContainText('地圖上找不到「外婆家」', { timeout: 15_000 })
})

test('找不到的地點可以搜尋後自己標，家人也看得到；放大的地圖可以拖', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  await serve(a)
  await serve(b)
  const { family } = await makeTrip(a, { name: '台南行' })
  await joinAs(b, family, '乙')
  await addStops(a, '外婆家')
  await a.getByRole('button', { name: '標出外婆家的位置' }).click({ timeout: 15_000 })
  const box = a.getByRole('dialog', { name: '「外婆家」在哪裡？' })
  await box.getByLabel('搜尋地點或地址').fill('沒有這裡')
  await box.getByRole('button', { name: '搜尋', exact: true }).click()
  await expect(box.getByRole('status')).toContainText('找不到')
  await box.getByLabel('搜尋地點或地址').fill('赤崁樓')
  await box.getByLabel('搜尋地點或地址').press('Enter')
  await box.getByRole('button', { name: /赤崁樓.*臺南市中西區/ }).click()
  await expectNoSideScroll(a)
  await box.getByRole('button', { name: '放在這裡' }).click()
  await expect(box).toBeHidden()
  await expect(pins(a)).toHaveCount(1)
  await expect(pins(b)).toHaveCount(1)
  // 自己標的，Google 地圖用座標打開
  const [lat, lon] = new URL((await pins(b).getAttribute('href'))!).searchParams.get('query')!.split(',').map(Number)
  expect(lat).toBeCloseTo(22.9975, 3)
  expect(lon).toBeCloseTo(120.2025, 3)

  await a.getByRole('button', { name: '放大地圖' }).click()
  const big = a.getByRole('dialog', { name: '今天路線' })
  const pin = big.getByRole('link', { name: /外婆家/ })
  await expect(pin).toBeVisible()
  await expectNoSideScroll(a)
  // 按著圖釘拖地圖：圖釘跟著走，但不會打開 Google 地圖
  const before = (await pin.boundingBox())!
  let popups = 0
  a.on('popup', () => popups++)
  await a.mouse.move(before.x + 25, before.y + 25)
  await a.mouse.down()
  await a.mouse.move(before.x + 60, before.y + 90, { steps: 8 })
  await a.waitForTimeout(150)
  await a.mouse.up()
  await expect.poll(async () => Math.round((await pin.boundingBox())!.y - before.y)).toBeGreaterThan(40)
  expect(popups).toBe(0)
  await big.getByRole('button', { name: '關閉' }).click()
  await expect(big).toBeHidden()
})

test('按了才查路況；結果可以一次填進行程', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await serve(a)
  let asked = 0
  await makeTrip(a, { name: '台南行' })
  await addStops(a, '安平古堡', '赤崁樓', '花園夜市')
  await expect(pins(a)).toHaveCount(3, { timeout: 15_000 })
  const button = a.getByRole('button', { name: '查路況和開車時間' })
  // 沒有設定金鑰的伺服器：說清楚還不能用
  await button.click()
  await expect(route(a)).toContainText('查路況還沒開通')

  const id = async (name: string) => (await card(a, name).getAttribute('data-stop'))!
  const ids = [await id('安平古堡'), await id('赤崁樓'), await id('花園夜市')]
  await a.route('**/api/traffic', (r) => (asked++, r.fulfill({ json: { ok: true, drives: [
    { from: ids[0], to: ids[1], minutes: 18, delay: 4, at: '10:00' }, { from: ids[1], to: ids[2], minutes: 75, delay: 0, at: '11:18' },
  ] } })))
  await a.waitForTimeout(800)
  expect(asked).toBe(0)
  await button.click()
  const result = a.getByRole('group', { name: '開車時間' })
  await expect(result.getByRole('listitem')).toHaveText([/安平古堡到赤崁樓18 分塞車多 4 分10:00 出發/, /1 小時 15 分11:18 出發/])
  await expectNoSideScroll(a)
  await result.getByRole('button', { name: '把時間填進行程' }).click()
  await expect(card(a, '赤崁樓')).toContainText('10:18')
  await expect(card(a, '花園夜市')).toContainText('12:33')
  await expect(route(a)).toContainText('路上 1 小時 33 分')
  // 換了順序，舊的結果就收起來
  await button.click()
  await expect(result).toBeVisible()
  await card(a, '花園夜市').getByRole('button', { name: /移動/ }).press('ArrowUp')
  await expect(result).toBeHidden()
})

test('一天 15 站也看得到；地圖連不上時，行程照常可以用', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a)
  await addStops(a, ...Array.from({ length: 15 }, (_, i) => `景點${i + 1}`))
  await expectNoSideScroll(a)
  await expect(route(a).getByRole('link', { name: /用 Google 地圖看整天路線/ })).toHaveCount(4)
  expect(await order(a)).toHaveLength(15)
})

test('旅程設定點一下打開，再點一下收合，也可以從最下面收起', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  const head = a.getByRole('button', { name: '旅程設定' })
  const name = a.getByRole('region', { name: '旅程設定' }).getByLabel('旅程名稱')
  await expect(head).toHaveAttribute('aria-expanded', 'false')
  await head.click()
  await expect(name).toBeVisible()
  await expect(head).toHaveAttribute('aria-expanded', 'true')
  await head.click()
  await expect(name).toBeHidden()
  await head.press('Enter')
  await a.getByRole('button', { name: '收起設定' }).click()
  await expect(name).toBeHidden()
  await expect(head).toBeFocused()
  await expect(head).toBeInViewport()
})

test('首頁：旅程是車票，寫還有幾天；去過的收在一起；自己在右上角', async ({ phone }) => {
  const [a, wide] = [await phone({ width: 360 }), await phone({ width: 1280, height: 900 })]
  const { family } = await makeTrip(a, { name: '下一趟旅程名稱很長很長很長很長也不會壞掉', start: taiwan(12), end: taiwan(14) })
  const another = async (name: string, start: string, end: string) => {
    await a.goto('/new')
    await a.getByLabel('旅程名稱').fill(name)
    await a.getByLabel('開始日期').fill(start)
    await a.getByLabel('結束日期').fill(end)
    await a.getByRole('button', { name: '建立旅程' }).click()
    await a.waitForURL(/\/trip\?id=/)
  }
  await another('正在玩的', taiwan(-1), taiwan(1))
  await another('去過的', taiwan(-9), taiwan(-7))
  for (const p of [a, wide]) {
    await p.goto('/')
    if (p === wide) await p.getByLabel('家庭密碼', { exact: true }).waitFor().then(() => p.getByLabel('家庭密碼', { exact: true }).fill(family.password)).then(() => p.getByRole('button', { name: '進入', exact: true }).click()).then(() => p.getByRole('button', { name: '甲', exact: true }).click())
    const tickets = p.getByRole('list', { name: '旅程' }).getByRole('link')
    await expect(tickets).toHaveText([/正在玩.*第2天/, /下一趟旅程名稱很長.*還有12天/])
    await expect(p.getByText('去過的旅程（1）')).toBeVisible()
    await expect(p.getByRole('link', { name: '去過的' })).toBeHidden()
    await p.getByText('去過的旅程（1）').click()
    await expect(p.getByRole('link', { name: /去過的.*玩了\s*3\s*天/ })).toBeVisible()
    await expect(p.getByRole('link', { name: /^甲，換人/ })).toHaveAttribute('href', '/family')
    await expectNoSideScroll(p)
  }
})
