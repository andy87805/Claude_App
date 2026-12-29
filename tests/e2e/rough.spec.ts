// 手機上常見的狀況：訊號不穩、離線打開、拖到一半家人也在改
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Page } from '@playwright/test'
import { addStops, card, expect, joinAs, makeTrip, openCard, order, setLeg, test, toDays, openMore } from './helpers'

const grip = (p: Page, name: string) => card(p, name).getByRole('button', { name: /移動/ })
const remove = async (p: Page, name: string) => {
  await openCard(p, name)
  await openMore(card(p, name))
  await card(p, name).getByRole('button', { name: '刪除這個地點' }).click()
}
async function hold(p: Page, name: string, toY: number) {
  await grip(p, name).evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 200))
  const box = (await grip(p, name).boundingBox())!
  await p.mouse.move(box.x + 20, box.y + 20)
  await p.mouse.down()
  await p.mouse.move(box.x + 20, toY, { steps: 5 })
}

test('一直送不出去時改成等著送，恢復後會自己送出', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '安平古堡')
  await openCard(a, '安平古堡')
  await a.route('**/rpc/apply_op', (r) => r.abort())
  const note = card(a, '安平古堡').getByLabel('備註')
  await note.fill('記得帶傘')
  await expect(a.getByText(/有 1 項等著送出/)).toBeVisible({ timeout: 12_000 })
  await a.unroute('**/rpc/apply_op')
  await expect(a.getByText(/等著送出/)).toHaveCount(0, { timeout: 12_000 })
  await a.reload()
  await toDays(a)
  await openCard(a, '安平古堡')
  await expect(note).toHaveValue('記得帶傘')
})

test('剛打完字就關掉網頁，重新打開後字還在', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await addStops(a, '安平古堡')
  await joinAs(b, family, '乙')
  await openCard(a, '安平古堡')
  await card(a, '安平古堡').getByLabel('備註').pressSequentially('記得帶傘')
  await a.reload()
  await toDays(a)
  await openCard(b, '安平古堡')
  await expect(card(b, '安平古堡').getByLabel('備註')).toHaveValue('記得帶傘')
})

test('正在拖的地點被家人刪除：拖曳結束，畫面不會自己捲動', async ({ phone }) => {
  const [a, b] = [await phone(), await phone({ height: 500 })]
  const { family } = await makeTrip(a)
  await addStops(a, '一', '二', '三', '四', '五', '六')
  await joinAs(b, family, '乙')
  await expect(card(b, '六')).toBeVisible()
  await hold(b, '二', 300)
  await expect(b.locator('.stops.dragging')).toBeVisible()
  await remove(a, '二')
  await expect(card(b, '二')).toBeHidden()
  await expect(b.locator('.stops.dragging')).toHaveCount(0)
  await b.mouse.move(100, 495)
  await b.mouse.up()
  const y = await b.evaluate(() => scrollY)
  await b.waitForTimeout(400)
  expect(await b.evaluate(() => scrollY)).toBe(y)
})

test('正在拖的地點被家人移動：放開後拖曳會結束', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await addStops(a, '一', '二', '三', '四')
  await joinAs(b, family, '乙')
  await expect(card(b, '四')).toBeVisible()
  await hold(b, '一', 260)
  await grip(a, '一').focus()
  await a.keyboard.press('ArrowDown')
  await expect.poll(() => order(b)).toEqual(['二', '一', '三', '四'])
  await b.mouse.up()
  await expect(b.locator('.stops.dragging')).toHaveCount(0)
})

test('拖到最下面時，網頁不會越捲越長', async ({ phone }) => {
  const a = await phone({ height: 500 })
  await makeTrip(a)
  await addStops(a, '一', '二', '三')
  const height = () => a.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  await hold(a, '一', 495)
  await a.waitForTimeout(1500)
  const held = await height()
  expect(held).toBeLessThan(before + 120) // 最多多出拖著的那張卡片
  await a.waitForTimeout(1000)
  expect(await height()).toBe(held)
  await a.mouse.up()
  await expect.poll(() => order(a)).toEqual(['二', '三', '一'])
  await a.getByRole('region', { name: '最近修改' }).waitFor()
})

test('填路段時間時家人換了順序，時間不會填到別的路段', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await addStops(a, '一', '二', '三')
  await joinAs(b, family, '乙')
  await expect(card(b, '三')).toBeVisible()
  await card(a, '三').getByRole('button', { name: '填入時間' }).click()
  await card(a, '三').getByLabel('從二到三要幾分鐘').fill('25')
  await grip(b, '二').focus()
  await b.keyboard.press('ArrowUp')
  await expect.poll(() => order(a)).toEqual(['二', '一', '三'])
  await a.getByRole('heading', { level: 1 }).click()
  await expect(card(a, '三').getByRole('button', { name: '填入時間' })).toBeVisible()
  await expect(card(b, '三').getByRole('button', { name: '填入時間' })).toBeVisible()
})

test('沒有網路時也能從頭打開看過的旅程', async ({ phone }) => {
  const a = await phone()
  const { tripUrl } = await makeTrip(a)
  await addStops(a, '安平古堡')
  await a.waitForFunction(async () => (await caches.keys()).length > 0 && !!(await caches.match('/trip')))
  await a.waitForTimeout(500)
  await a.context().setOffline(true)
  await a.goto('about:blank')
  await a.goto(tripUrl)
  await toDays(a)
  await expect(card(a, '安平古堡')).toBeVisible()
  await expect(a.getByText(/沒有網路，照樣可以改/)).toBeVisible()
  expect(await a.evaluate(async () => (await fetch('/cat/body.webp')).status), '貓的圖也有存').toBe(200)
  await a.goto('/')
  await a.getByRole('link', { name: /測試旅程/ }).click()
  await toDays(a)
  await expect(card(a, '安平古堡')).toBeVisible()
})

test('沒有網路時改的，關掉 APP 再打開還在；有網路後打開首頁就會送出，沒存到的會說是哪一項', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family, tripUrl } = await makeTrip(a)
  await addStops(a, '安平古堡', '赤崁樓')
  await a.waitForFunction(async () => !!(await caches.match('/trip')) && !!(await caches.match('/')))
  await a.waitForTimeout(500)
  await joinAs(b, family, '乙')
  await a.context().setOffline(true)
  await addStops(a, '花園夜市')
  await openCard(a, '安平古堡')
  await card(a, '安平古堡').getByLabel('時間（選填）').fill('10:30')
  await expect(a.getByText(/有 2 項等著送出/)).toBeVisible()
  await a.goto('about:blank')
  await a.goto(tripUrl)
  await toDays(a)
  await expect.poll(() => order(a)).toEqual(['安平古堡', '赤崁樓', '花園夜市'])
  await expect(a.getByText(/有 2 項等著送出/)).toBeVisible()
  await remove(b, '安平古堡')
  await a.goto('about:blank')
  await a.context().setOffline(false)
  await a.goto('/')
  await expect(a.getByText('沒網路時改的「安平古堡」沒有存到，可能已經被家人刪除了')).toBeVisible()
  await expect(card(b, '花園夜市')).toBeVisible()
  await a.getByRole('link', { name: /測試旅程/ }).click()
  await toDays(a)
  await expect.poll(() => order(a)).toEqual(['赤崁樓', '花園夜市'])
  await expect(a.getByText(/等著送出/)).toHaveCount(0)
})

test('登入憑證過期又連不上：先看得到存下來的行程，恢復後即時同步也回來', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family, tripUrl } = await makeTrip(a)
  await addStops(a, '安平古堡')
  await joinAs(b, family, '乙')
  await expect(card(b, '安平古堡')).toBeVisible()
  await b.waitForTimeout(300)
  await b.goto('/new') // 離開旅程頁，改掉憑證的到期時間
  await b.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), expires_at: 1000, expires_in: 0 }))
  })
  await b.route(/54321/, (r) => r.abort())
  await b.goto(tripUrl)
  await toDays(b)
  await expect(b.getByText(/現在連不上，照樣可以改/)).toBeVisible()
  await b.unroute(/54321/)
  await b.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(b.getByRole('listitem', { name: '甲，在線' })).toBeVisible({ timeout: 15_000 })
  await addStops(a, '赤崁樓')
  await expect(card(b, '赤崁樓')).toBeVisible({ timeout: 2000 })
})

test('路段的輸入欄字夠大，iPhone 不會自動放大畫面', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '一', '二')
  await setLeg(a, '二', 20)
  await card(a, '二').getByRole('button', { name: /20 分鐘/ }).click()
  const small = await a.evaluate(() => [...document.querySelectorAll('input, select, textarea')]
    .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.getAttribute('aria-label') ?? e.id))
  expect(small).toEqual([])
})

test('有一張貓圖下載失敗，第一次用的手機離線時還是打得開行程', async ({ phone }) => {
  const site = createServer(async (req, res) => {
    if (req.url === '/cat/peek.webp') return res.writeHead(500).end()
    const r = await fetch(`http://localhost:3100${req.url}`, { redirect: 'manual' })
    const type = r.headers.get('content-type')
    res.writeHead(r.status, type ? { 'content-type': type } : {}).end(Buffer.from(await r.arrayBuffer()))
  })
  await new Promise<void>((r) => site.listen(0, r))
  try {
    const a = await phone()
    const { port } = site.address() as AddressInfo
    await a.goto(`http://localhost:${port}/`)
    await expect.poll(() => a.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state)).toBe('activated')
    expect(await a.evaluate(async () => [!!(await caches.match('/trip')), !!(await caches.match('/cat/body.webp'))])).toEqual([true, true])
  } finally {
    site.closeAllConnections()
    site.close()
  }
})
