import type { Page } from '@playwright/test'
import { askPlace, addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, order, pickStops, taiwan, test, openMore } from './helpers'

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
  const askedB = (await serve(a), await serve(b))
  const { family } = await makeTrip(a, { name: '台南行' })
  await expect(route(a)).toHaveCount(0)
  await pickStops(a, '安平古堡', '赤崁樓', '花園夜市')
  await expect(pins(a)).toHaveCount(3, { timeout: 15_000 })
  expect(await labels(a)).toEqual(['第 1 站 安平古堡', '第 2 站 赤崁樓', '第 3 站 花園夜市'])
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
  await expect(route(a)).toContainText('「外婆家」還沒標位置', { timeout: 15_000 })
})

test('找不到的地點可以搜尋後自己標，家人也看得到；放大的地圖可以拖', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  await serve(a)
  await serve(b)
  const { family } = await makeTrip(a, { name: '台南行' })
  await joinAs(b, family, '乙')
  await addStops(a, '外婆家', '赤崁樓')
  // 只加名稱：不會自己亂猜位置
  await a.waitForTimeout(1500)
  await expect(pins(a)).toHaveCount(0)
  await expect(route(a)).toContainText('「赤崁樓」還沒標位置')
  await a.getByRole('button', { name: '標出外婆家的位置' }).click({ timeout: 15_000 })
  const box = a.getByRole('dialog', { name: '「外婆家」在哪裡？' })
  await box.getByLabel('搜尋，或貼 Google 地圖連結').fill('沒有這裡')
  await box.getByRole('button', { name: '搜尋', exact: true }).click()
  await expect(box.getByRole('status')).toContainText('找不到')
  await box.getByLabel('搜尋，或貼 Google 地圖連結').fill('赤崁樓')
  await box.getByLabel('搜尋，或貼 Google 地圖連結').press('Enter')
  await box.getByRole('button', { name: /赤崁樓.*臺南市中西區/ }).click()
  await expectNoSideScroll(a)
  await box.getByRole('button', { name: '放在這裡' }).click()
  await expect(box).toBeHidden()
  await expect(pins(a)).toHaveCount(1)
  await expect(pins(b)).toHaveCount(1)
  // 從清單選的，用名稱打開；拖動地圖自己對準的，用座標打開
  expect(new URL((await pins(b).getAttribute('href'))!).searchParams.get('query')).toBe('外婆家')
  await openCard(a, '外婆家')
  await openMore(card(a, '外婆家'))
  await card(a, '外婆家').getByRole('button', { name: '改地圖上的位置' }).click()
  const map = (await box.getByRole('group', { name: /拖動/ }).boundingBox())!
  await a.mouse.move(map.x + 120, map.y + 120)
  await a.mouse.down()
  await a.mouse.move(map.x + 125, map.y + 160, { steps: 8 })
  await a.mouse.up()
  await expect(box.getByRole('status')).toContainText('圖釘尖端')
  await box.getByRole('button', { name: '放在這裡' }).click()
  await expect(box).toBeHidden()
  await expect(pins(b)).toHaveAttribute('href', /query=22\.\d+/)
  const [lat, lon] = new URL((await pins(b).getAttribute('href'))!).searchParams.get('query')!.split(',').map(Number)
  expect(lat).toBeCloseTo(22.998, 2)
  expect(lon).toBeCloseTo(120.2025, 2)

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

test('加地點時先選是哪一個：空格寫法也找得到，同名的看地址選，家人直接看到正確位置', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  const row = (name: string, lat: number, lon: number, where: string) => ({ name, lat: String(lat), lon: String(lon), importance: 0.05, display_name: `${name}, ${where}, 臺灣` })
  const found: Record<string, unknown[]> = {
    'X park': [row('竹科X基地 Park', 24.8086, 120.9915, '東區, 新竹市')],
    Xpark: [row('Xpark', 25.0172, 121.2141, '春德路, 中壢區, 桃園市')],
    度小月: [row('度小月', 22.9922, 120.2, '中正路, 中西區, 臺南市'), row('度小月', 25.0416, 121.5535, '忠孝東路, 大安區, 臺北市')],
  }
  for (const p of [a, b]) await p.context().route(/openstreetmap\.org/, (r) => {
    const url = new URL(r.request().url())
    return url.hostname.startsWith('tile') ? r.fulfill({ contentType: 'image/png', body: TILE }) : r.fulfill({ json: found[url.searchParams.get('q')!] ?? [], headers: { 'access-control-allow-origin': '*' } })
  })
  const { family } = await makeTrip(a, { name: '桃園行' })
  await joinAs(b, family, '乙')
  const ask = (name: string) => askPlace(a, name)
  let box = await ask('X park')
  await expect(box.getByRole('button', { name: '加入行程' })).toBeDisabled()
  const right = box.getByRole('button', { name: /^Xpark.*桃園市中壢區/ })
  await expect(right).toBeVisible({ timeout: 15_000 })
  await expect(box.getByRole('list', { name: '搜尋結果' }).getByRole('listitem')).toHaveCount(1)
  // 關掉就不加，打的字還在
  await box.getByRole('button', { name: '關閉' }).click()
  const form = a.getByRole('dialog', { name: '新增行程' })
  await expect(form.getByLabel('名稱')).toHaveValue('X park')
  expect(await order(a)).toEqual([])
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  await right.click({ timeout: 15_000 })
  await expect(right).toHaveAttribute('aria-pressed', 'true')
  await expectNoSideScroll(a)
  await box.getByRole('button', { name: '加入行程' }).click()
  await expect(form).toHaveCount(0)
  await expect(pins(b)).toHaveCount(1)
  // 只有一個叫這個名字，Google 地圖用名稱打開才有店家資料
  const query = async (name: RegExp) => new URL((await route(b).getByRole('link', { name }).getAttribute('href'))!).searchParams.get('query')
  expect(await query(/X park/)).toBe('X park')

  box = await ask('度小月')
  await box.getByRole('button', { name: /臺南市中西區.*離X park \d+ 公里/ }).click({ timeout: 15_000 })
  await box.getByRole('button', { name: '加入行程' }).click()
  await expect(pins(b)).toHaveCount(2)
  expect(await query(/度小月/)).toBe('22.9922,120.2')

  // 標錯的可以重新選
  await openCard(b, '度小月')
  await openMore(card(b, '度小月'))
  await card(b, '度小月').getByRole('button', { name: '改地圖上的位置' }).click()
  await b.getByRole('button', { name: /臺北市大安區/ }).click({ timeout: 15_000 })
  await b.getByRole('button', { name: '放在這裡' }).click()
  await expect.poll(() => a.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('.route .spot a')].map((l) => new URL(l.href).searchParams.get('query')))).toContain('25.0416,121.5535')
})

test('按了才查路況；結果可以一次填進行程', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await serve(a)
  let asked = 0
  await makeTrip(a, { name: '台南行' })
  await pickStops(a, '安平古堡', '赤崁樓', '花園夜市')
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
  await expect(card(a, '赤崁樓')).toContainText('18 分')
  await expect(card(a, '花園夜市')).toContainText('1 小時 15 分')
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

test('首頁：旅程是車票，寫還有幾天；去過的收在另一頁；自己在右上角', async ({ phone }) => {
  const [a, wide] = [await phone({ width: 360 }), await phone({ width: 1280, height: 900 })]
  const { family } = await makeTrip(a, { name: '下一趟旅程名稱很長很長很長很長也不會壞掉', start: taiwan(12), end: taiwan(14) })
  const another = async (name: string, start: string, end: string) => {
    await a.goto('/new')
    await a.getByLabel('旅程名稱').fill(name)
    await a.getByLabel('開始日期').fill(start)
    await a.getByLabel('結束日期').fill(end)
    await a.getByLabel('去哪裡').fill('台灣')
    await a.getByRole('button', { name: '全選' }).click()
    await a.getByRole('button', { name: '建立旅程' }).click()
    await a.waitForURL(/\/trip\?id=/)
  }
  await another('正在玩的', taiwan(-1), taiwan(1))
  await another('去過的', taiwan(-9), taiwan(-7))
  for (const p of [a, wide]) {
    await p.goto('/')
    if (p === wide) await p.getByLabel('家庭密碼', { exact: true }).waitFor().then(() => p.getByLabel('家庭密碼', { exact: true }).fill(family.password)).then(() => p.getByRole('button', { name: '進入', exact: true }).click()).then(() => p.getByRole('button', { name: '甲', exact: true }).click())
    const tickets = p.getByRole('list', { name: '旅程' }).getByRole('listitem')
    await expect(tickets).toHaveText([/正在玩.*第2天/, /下一趟旅程名稱很長.*還有12天/])
    await expect(p.getByRole('link', { name: '去過的', exact: true })).toHaveCount(0)
    await expect(p.getByRole('link', { name: /^甲，換人/ })).toHaveAttribute('href', '/family')
    await expectNoSideScroll(p)
    await p.getByRole('link', { name: /去過的旅程.*1 趟，上次是「去過的」/ }).click()
    await expect(p).toHaveURL(/\/past$/)
    await expect(p.getByText('一共 1 趟，玩了 3 天。')).toBeVisible()
    await expect(p.getByRole('region', { name: `${taiwan(-9).slice(0, 4)} 年` }).getByRole('listitem')).toHaveText(/去過的.*玩了3天/)
    await expectNoSideScroll(p)
  }
})

test('旅程名稱前面有國旗：首頁、旅程裡、填「去哪裡」時都看得到；改了地方跟著換', async ({ phone }) => {
  const a = await phone({ width: 360 })
  const { tripUrl } = await makeTrip(a, { name: '名稱很長很長很長很長很長很長的旅程', start: taiwan(5), end: taiwan(7) })
  const top = a.getByRole('banner')
  await expect(top.getByRole('img', { name: '台灣' })).toBeVisible()
  await a.getByRole('button', { name: '旅程設定' }).click()
  await a.getByLabel('去哪裡').fill('德國、瑞士、法國')
  for (const n of ['德國', '瑞士', '法國']) await expect(a.locator('form .flags').getByRole('img', { name: n })).toBeVisible()
  await expectNoSideScroll(a)
  await a.getByRole('button', { name: '儲存' }).click()
  await expect(top.getByRole('img')).toHaveCount(3)
  await a.goto('/')
  const flags = a.getByRole('list', { name: '旅程' }).getByRole('img')
  await expect(flags).toHaveCount(3)
  // 圖真的有載入，不是破圖
  for (const f of await flags.all()) expect(await f.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0)
  await expectNoSideScroll(a)
  // 看過的國旗沒有網路也在
  await a.evaluate(() => navigator.serviceWorker.ready)
  await a.goto(tripUrl)
  await a.goto('/')
  await expect.poll(() => a.evaluate(async () => !!(await caches.match('/flags/de.svg')))).toBe(true)
})

test('去過的旅程：從裡面返回會回到這一頁，沒有網路也打得開；日期改到以後就回首頁', async ({ phone }) => {
  const a = await phone({ width: 360 })
  const { tripUrl } = await makeTrip(a, { name: '名稱很長很長很長很長很長很長看看會不會壞掉', start: taiwan(-3), end: taiwan(-1), whole: true })
  await a.getByRole('link', { name: '回到去過的旅程' }).click()
  await expect(a).toHaveURL(/\/past$/)
  await expect(a.getByRole('link', { name: /名稱很長/ })).toBeVisible()
  await expectNoSideScroll(a)
  await a.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => a.evaluate(async () => !!(await caches.match('/past')))).toBe(true)
  await a.context().setOffline(true)
  await a.reload()
  await expect(a.getByText('現在連不上，先顯示這支手機存過的旅程')).toBeVisible()
  await expect(a.getByRole('link', { name: /名稱很長/ })).toBeVisible()
  await a.context().setOffline(false)

  await a.goto('/')
  await expect(a.getByRole('heading', { name: '接下來還沒有旅程' })).toBeVisible()
  await expectNoSideScroll(a)
  await a.goto(tripUrl)
  await a.getByRole('button', { name: '旅程設定' }).click()
  await a.getByLabel('結束日期').fill(taiwan(1))
  await a.getByRole('button', { name: '儲存' }).click()
  await a.getByRole('link', { name: '回到旅程列表' }).click()
  await expect(a.getByRole('list', { name: '旅程' }).getByRole('listitem')).toHaveText(/正在玩/)
  await expect(a.getByRole('link', { name: /去過的旅程/ })).toHaveCount(0)
})

test('首頁按鉛筆直接改旅程名稱：Enter 儲存、Esc 取消、存不到會說；整張車票還是能點', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  const { family } = await makeTrip(a, { name: '日本旅行' })
  await joinAs(b, family, '乙')
  await a.goto('/')
  const pencil = a.getByRole('button', { name: '改「日本旅行」的名稱' })
  const name = a.getByLabel('旅程名稱')
  await pencil.click()
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('日本旅行')
  await name.fill('不要存')
  await name.press('Escape')
  await expect(pencil).toBeFocused()
  await pencil.click()
  await name.fill('  ')
  await expect(a.getByRole('button', { name: '儲存' })).toBeDisabled()
  // 存不到：字還在，可以再按一次
  await a.route('**/rpc/apply_op', (r) => r.abort())
  await name.fill('東京十天')
  await name.press('Enter')
  await expect(a.getByRole('listitem').getByRole('alert')).toBeVisible()
  await expect(name).toHaveValue('東京十天')
  await expectNoSideScroll(a)
  await a.unroute('**/rpc/apply_op')
  await a.getByRole('button', { name: '儲存' }).click()
  await expect(a.getByRole('link', { name: '東京十天' })).toBeVisible()
  await expect(a.getByRole('button', { name: '改「東京十天」的名稱' })).toBeFocused()
  await expect(b.getByRole('heading', { level: 1, name: '東京十天' })).toBeVisible()
  await a.reload()
  await expect(a.getByRole('link', { name: '東京十天' })).toBeVisible()
  const stub = (await a.locator('.stub').boundingBox())!
  await a.mouse.click(stub.x + stub.width / 2, stub.y + stub.height / 2)
  await a.waitForURL(/\/trip\?id=/)
})

const paste = (box: ReturnType<Page['getByLabel']>, text: string) => box.evaluate((el: HTMLInputElement, t) => {
  el.focus()
  el.setRangeText(t, 0, el.value.length, 'end')
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
}, text)

test('貼 Google 地圖的連結：名稱自己填好，位置直接是對的，打開也是同一家', async ({ phone }) => {
  const a = await phone({ width: 320 })
  const asked = await serve(a)
  await makeTrip(a)
  await a.getByRole('button', { name: '新增行程' }).click()
  const form = a.getByRole('dialog', { name: '新增行程' })
  await paste(form.getByLabel('名稱'), 'https://www.google.com/maps/place/%E7%94%B2%E6%8B%89%E9%BA%B5/@23.1,120.3,17z/data=!4m6!3m5!1s0x60188bbd9009ec09:0x481a93f0d2a409dd!8m2!3d22.9975!4d120.2025!16s?entry=ttu')
  await expect(form.getByLabel('名稱')).toHaveValue('甲拉麵')
  await expect(form.getByRole('status')).toContainText('從 Google 地圖讀到了')
  await expectNoSideScroll(a)
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  const box = a.getByRole('dialog', { name: '要加哪一個「甲拉麵」？' })
  await expect(box.getByRole('list', { name: '搜尋結果' }).getByRole('button', { pressed: true })).toContainText('甲拉麵')
  await expectNoSideScroll(a)
  await box.getByRole('button', { name: '加入行程' }).click()
  await expect(card(a, '甲拉麵')).toBeVisible()
  expect(asked).toEqual([])
  const href = new URL((await pins(a).first().getAttribute('href'))!)
  expect(Object.fromEntries(href.searchParams)).toMatchObject({ query: '22.9975,120.2025', query_place_id: 'ChIJCewJkL2LGGAR3Qmk0vCTGkg' })
})

test('手機分享的連結只有大概位置：附近有同名的就選它，沒有就請人對準；讀不出來會說怎麼辦', async ({ phone }) => {
  const a = await phone()
  await serve(a)
  await makeTrip(a)
  const near = (name: string) => ({ ok: true, place: { name, where: '某地址', at: { lat: 22.998, lon: 120.202 }, exact: false, placeId: 'ChIJ_x' } })
  const answers: object[] = [{ ok: false, why: 'none' }, near('赤崁樓'), near('乙小店')]
  await a.route('**/api/place', (r) => r.fulfill({ json: answers.shift() }))
  await a.getByRole('button', { name: '新增行程' }).click()
  const form = a.getByRole('dialog', { name: '新增行程' })
  const name = form.getByLabel('名稱')
  await paste(name, 'https://maps.app.goo.gl/list?g_st=ic')
  await expect(form.getByRole('status')).toContainText('讀不出是哪個地點')
  await expect(name).toHaveValue('')
  await paste(name, '赤崁樓 https://maps.app.goo.gl/abc?g_st=ic')
  await expect(name).toHaveValue('赤崁樓')
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  const box = a.getByRole('dialog', { name: '要加哪一個「赤崁樓」？' })
  await expect(box.getByRole('button', { pressed: true })).toContainText('赤崁樓', { timeout: 15_000 })
  await box.getByRole('button', { name: '加入行程' }).click()
  await expect(card(a, '赤崁樓')).toBeVisible()

  // 已經在行程裡的，在選位置那裡貼也可以
  await addStops(a, '乙小店')
  await route(a).getByRole('button', { name: '標出乙小店的位置' }).click()
  const place = a.getByRole('dialog', { name: '「乙小店」在哪裡？' })
  await paste(place.getByLabel('搜尋，或貼 Google 地圖連結'), 'https://maps.app.goo.gl/def?g_st=ic')
  await expect(place.getByRole('status')).toContainText('大概位置', { timeout: 15_000 })
  await place.getByRole('button', { name: '放在這裡' }).click()
  await expect(pins(a)).toHaveCount(2)
  const urls = () => pins(a).evaluateAll((l) => l.map((e) => new URL((e as HTMLAnchorElement).href).searchParams.get('query_place_id')))
  await expect.poll(urls).toEqual(['ChIJ_x', 'ChIJ_x'])
})

test('日本的地方用中文寫也自動找到、直接選好；同名的有好幾個就讓人選', async ({ phone }) => {
  const a = await phone({ width: 320 })
  const asked: string[] = []
  await a.context().route(/nominatim/, (r) => {
    const q = new URL(r.request().url()).searchParams.get('q')!
    asked.push(q)
    const hit = (lat: number) => ({ name: q, lat: String(lat), lon: '138.8', importance: 0.1, display_name: `${q}, 某町, 日本` })
    return r.fulfill({ json: q === '甲スキー場' ? [hit(36.9)] : q === '乙店' ? [hit(36.9), hit(35.1)] : [], headers: { 'access-control-allow-origin': '*' } })
  })
  await makeTrip(a, { where: '日本' })
  const box = await askPlace(a, '甲滑雪場')
  await expect(box.getByRole('button', { pressed: true })).toContainText('甲スキー場', { timeout: 15_000 })
  await expect(box.getByRole('status')).toContainText('地圖上的位置對嗎')
  expect(asked[0]).toBe('甲スキー場')
  await box.getByRole('button', { name: '加入行程' }).click()
  await expect(card(a, '甲滑雪場')).toBeVisible()
  await expect(pins(a)).toHaveCount(1)

  const many = await askPlace(a, '乙店')
  await expect(many.getByRole('list', { name: '搜尋結果' }).getByRole('button')).toHaveCount(2, { timeout: 15_000 })
  await expect(many.getByRole('status')).toContainText('點一個')
  await expect(many.getByRole('button', { name: '加入行程' })).toBeDisabled()
})

test('別的國家用中文找不到，翻成當地名稱再找；翻不出來就照舊', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await a.context().route(/nominatim/, (r) => {
    const q = new URL(r.request().url()).searchParams.get('q')!
    return r.fulfill({ json: q === '갑타워' ? [{ name: 'N甲塔', lat: '37.551', lon: '126.988', importance: 0.3, display_name: 'N甲塔, 某區, 首爾, 韓國' }] : [], headers: { 'access-control-allow-origin': '*' } })
  })
  const sent: object[] = []
  await a.route('**/api/local-name', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({ json: { names: sent.length === 1 ? ['갑타워', 'Gap Tower'] : [] } })
  })
  const { tripUrl } = await makeTrip(a, { where: '韓國' })
  const box = await askPlace(a, '甲塔樓')
  await expect(box.getByRole('button', { pressed: true })).toContainText('N甲塔', { timeout: 20_000 })
  await expect(box.getByRole('status')).toContainText('用當地名稱「갑타워」找到的')
  await expectNoSideScroll(a)
  expect(sent).toEqual([{ tripId: new URL(tripUrl).searchParams.get('id'), name: '甲塔樓' }])
  await box.getByRole('button', { name: '加入行程' }).click()
  await expect(pins(a)).toHaveCount(1)

  const none = await askPlace(a, '乙塔樓')
  await expect(none.getByRole('status')).toContainText('找不到', { timeout: 20_000 })
  expect(sent).toHaveLength(2)
})
