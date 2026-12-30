import type { Locator, Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { addStops, card, expect, expectNoSideScroll, inviteLink, joinAs, makeTrip, openChanges, taiwan, test, toDays, visit, openMore, settled } from './helpers'

const list = (p: Page) => p.getByRole('region', { name: '想去清單' })
const wish = (p: Page, name: string) => list(p).getByRole('listitem', { name, exact: true })
const names = (p: Page) => list(p).locator('li').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')))
const all = (p: Page) => p.getByRole('button', { name: '旅程', exact: true })
const days = (p: Page) => p.getByRole('region', { name: '每一天' })
const boardText = (p: Page) => p.locator('.board').evaluate((el) => [...el.querySelectorAll('.t')].map((c) => c.textContent).join('').replace(/\s/g, ''))

async function addWish(p: Page, name: string) {
  await list(p).getByRole('button', { name: '加一個想去的地方' }).click()
  const form = p.getByRole('dialog', { name: '加一個想去的地方' })
  await form.getByLabel('名稱').fill(name)
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  await p.getByRole('button', { name: '只加名稱' }).click()
  await expect(wish(p, name)).toBeVisible()
}
async function addHotel(p: Page, name: string, nights: string) {
  await p.getByRole('button', { name: '新增住宿' }).click()
  const form = p.getByRole('dialog', { name: '新增住宿' })
  await form.getByLabel('飯店名稱').fill(name)
  await form.getByLabel('住幾晚').selectOption(nights)
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  await p.getByRole('button', { name: '只加名稱' }).click()
  await expect(card(p, name)).toBeVisible()
}

test('想去清單：全家一起加、按愛心，愛心多的在前；排進某一天就離開清單，刪掉又回來', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  const { family } = await makeTrip(a, { whole: true })
  await joinAs(b, family, '乙', true)
  await expect(all(a)).toHaveAttribute('aria-current', 'page')
  await expect(list(a)).toContainText('看到想去的地方先加進來')
  await addWish(a, '安平古堡')
  await addWish(a, '奇美博物館')
  await expect.poll(() => names(b)).toEqual(['安平古堡', '奇美博物館'])

  // 加的人已經算一顆愛心
  const heart = (p: Page, name: string) => wish(p, name).getByRole('button', { name: /我也想去/ })
  await expect(heart(a, '奇美博物館')).toHaveAttribute('aria-pressed', 'true')
  await expect(heart(b, '奇美博物館')).toHaveAttribute('aria-pressed', 'false')
  await heart(b, '奇美博物館').click()
  await expect.poll(() => names(a)).toEqual(['奇美博物館', '安平古堡'])
  await expect(heart(a, '奇美博物館')).toHaveAccessibleName('我也想去奇美博物館，2 個人想去')
  await expect(wish(a, '奇美博物館').locator('.riders .sr')).toHaveText(['甲', '乙'])
  await expectNoSideScroll(a)

  await wish(a, '奇美博物館').getByRole('button', { name: '排進哪一天' }).click()
  const pick = a.getByRole('dialog', { name: '「奇美博物館」排哪一天？' })
  await expect(pick.getByRole('listitem')).toHaveCount(3)
  await expect(pick).toContainText('那天還是空的')
  await expectNoSideScroll(a)
  await pick.getByRole('button', { name: /2\/11/ }).click()
  await expect(a.getByText('「奇美博物館」排進第 2 天了')).toBeVisible()
  await expect.poll(() => names(b)).toEqual(['安平古堡'])
  await expect(days(b).locator('.dayrow').nth(1)).toContainText('奇美博物館')

  // 那一天刪掉後，回到清單
  await days(b).getByRole('button', { name: /第 2 天/ }).click()
  await card(b, '奇美博物館').getByRole('button', { name: /奇美博物館/ }).first().click()
  await openMore(card(b, '奇美博物館'))
  await card(b, '奇美博物館').getByRole('button', { name: /刪除/ }).click()
  await expect.poll(() => names(a)).toEqual(['奇美博物館', '安平古堡'])

  // 不去了
  await wish(a, '安平古堡').getByRole('button', { name: '排進哪一天' }).click()
  await a.getByRole('button', { name: '不去了，從清單拿掉' }).click()
  await a.getByRole('button', { name: '拿掉', exact: true }).click()
  await expect.poll(() => names(a)).toEqual(['奇美博物館'])
  // 清單的事不列在最近修改
  await openChanges(a)
  await expect(a.getByRole('region', { name: '最近修改' })).not.toContainText('安平古堡')
})

test('清單很長時先看三個；同一個地方不會加兩次；離線時照樣能按', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { whole: true })
  for (const n of ['一', '二', '三']) await addWish(a, n)
  await addWish(a, '名稱非常非常非常非常非常長的地方，看看卡片會不會被撐破掉呢？')
  await list(a).getByRole('button', { name: '只看前 3 個' }).click()
  await expect(list(a).getByRole('listitem')).toHaveCount(3)
  await list(a).getByRole('button', { name: '看全部 4 個' }).click()
  await expect(list(a).getByRole('listitem')).toHaveCount(4)
  await expectNoSideScroll(a)
  await list(a).getByRole('button', { name: '加一個想去的地方' }).click()
  await a.getByRole('dialog').getByLabel('名稱').fill('二')
  await a.getByRole('dialog').getByRole('button', { name: '下一步：選位置' }).click()
  await expect(a.getByText('「二」已經在清單裡了')).toBeVisible()
  await a.context().setOffline(true)
  await list(a).getByRole('button', { name: /我也想去二/ }).click()
  await expect(list(a).getByRole('listitem', { name: '二' })).toContainText('等著送出')
  await a.context().setOffline(false)
  await expect(list(a).getByText('等著送出')).toHaveCount(0)
  await a.reload()
  await list(a).getByRole('button', { name: '看全部 4 個' }).click()
  await expect(list(a).getByRole('button', { name: '我也想去二，0 個人想去' })).toBeVisible()
})

test('「旅程」一頁：照住宿分段，缺什麼直接寫出來；換住宿那天可以直接加交通，點一天就到那天', async ({ phone }) => {
  const a = await phone({ width: 360 })
  const { tripUrl } = await makeTrip(a, { end: '2027-02-13' })
  await addHotel(a, '南邊飯店', '1')
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await addHotel(a, '北邊飯店', '2')
  await addStops(a, '安平古堡')
  await all(a).click()
  await expect.poll(() => boardText(a)).toBe('旅程總覽還有3天是空的')
  await expect(days(a).locator('.base')).toHaveCount(3)
  await expect(days(a).locator('.base').nth(0)).toContainText('南邊飯店2/10 到 2/11，1 晚付款未確認')
  await expect(days(a).locator('.base').nth(2)).toContainText('回家')
  await expect(days(a).getByText('還沒排', { exact: true })).toHaveCount(3)
  await expectNoSideScroll(a)

  await expect(days(a)).toContainText('這天要換住宿，還沒排怎麼去')
  await days(a).getByRole('button', { name: '加 2/11 的交通' }).click()
  const form = a.getByRole('dialog', { name: '新增行程' })
  await expect(form.getByRole('radio', { name: '交通' })).toBeChecked()
  await form.getByRole('button', { name: '關閉' }).click()
  await expect(form).toHaveCount(0)

  await days(a).getByRole('button', { name: /第 2 天/ }).click()
  await expect(a.getByRole('button', { name: /^第 2 天/ })).toHaveAttribute('aria-current', 'date')
  await expect(card(a, '安平古堡')).toBeVisible()
  // 還沒出發：重新打開先看「旅程」
  await a.goto(tripUrl)
  await expect(all(a)).toHaveAttribute('aria-current', 'page')
  for (const width of [390, 1280]) {
    await a.setViewportSize({ width, height: 900 })
    await expectNoSideScroll(a)
  }
})

test('總覽裡點住宿、航班、地點，直接打開那一筆的修改頁，存好後還在總覽', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  const { family } = await makeTrip(a)
  await addHotel(a, '名字很長很長的南邊海景溫泉飯店', '1')
  await addStops(a, '安平古堡')
  await a.getByRole('button', { name: '新增行程' }).click()
  const add = a.getByRole('dialog', { name: '新增行程' })
  await add.getByText('航班', { exact: true }).click()
  await add.getByLabel('航班編號').fill('CI 108')
  await add.getByLabel('從', { exact: true }).fill('桃園')
  await add.getByLabel('到', { exact: true }).fill('成田')
  await add.getByRole('button', { name: '加入行程' }).click()
  await joinAs(b, family, '乙', true)
  await all(a).click()
  await expectNoSideScroll(a)
  for (const item of await days(a).locator('.base > header button, .dayrow button').all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44)

  await days(a).getByRole('button', { name: /南邊海景/ }).click()
  const stay = a.getByRole('dialog', { name: '修改住宿' })
  await stay.getByLabel('付款').selectOption({ label: '已付款' })
  await stay.getByRole('button', { name: '存起來' }).click()
  await expect(stay).toHaveCount(0)
  await expect(days(b).getByRole('button', { name: /南邊海景/ })).not.toContainText('付款未確認')

  await days(a).getByRole('button', { name: /CI 108/ }).click()
  const flight = a.getByRole('dialog', { name: '修改航班' })
  await flight.getByLabel('起飛').fill('14:25')
  await flight.getByRole('button', { name: '存起來' }).click()
  await expect(days(b).getByRole('button', { name: /CI 108/ })).toContainText('14:25')

  await days(a).getByRole('button', { name: /安平古堡/ }).click()
  const place = a.getByRole('dialog', { name: '修改「安平古堡」' })
  await place.getByLabel('時間（選填）').fill('10:30')
  await place.getByLabel('備註').fill('記得帶傘')
  await expectNoSideScroll(a)
  await place.getByRole('button', { name: '關閉' }).click()
  await expect(place).toHaveCount(0)
  await expect(days(b).getByRole('button', { name: /安平古堡/ })).toContainText('10:30')
  await expect(all(a)).toHaveAttribute('aria-current', 'page')

  // 移到別天、刪除：做完自己關掉
  await days(a).getByRole('button', { name: /安平古堡/ }).click()
  await expect(place.getByLabel('備註')).toHaveValue('記得帶傘')
  await openMore(place)
  await place.getByLabel('移到別天').selectOption({ index: 1 })
  await expect(place).toHaveCount(0)
  await expect(days(a).locator('.dayrow').nth(1)).toContainText('安平古堡')
  await days(a).getByRole('button', { name: /安平古堡/ }).click()
  await openMore(place)
  await place.getByRole('button', { name: '刪除這個地點' }).click()
  await expect(place).toHaveCount(0)
  await expect(days(a).getByText('安平古堡')).toHaveCount(0)
  // 點日期旁邊的空白處，是到那一天
  await days(a).locator('.dayrow').nth(1).click()
  await expect(a.getByRole('button', { name: /^第 2 天/ })).toHaveAttribute('aria-current', 'date')
})

test('旅行期間打開先看今天', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(-1), end: taiwan(1), whole: true })
  await expect(a.getByRole('button', { name: /^第 2 天/ })).toHaveAttribute('aria-current', 'date')
})

test('首頁的齒輪打開整體設定：每趟旅程都能下載備份，沒有網路也可以', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a, { name: '台南行' })
  await addStops(a, '安平古堡')
  await a.getByRole('button', { name: '旅程設定' }).click()
  await expect(a.getByRole('heading', { name: '邀請朋友' })).toBeVisible()
  for (const moved of ['手機通知', '自己存一份']) await expect(a.getByRole('heading', { name: moved })).toHaveCount(0)

  await a.goto('/')
  await expect(a.getByRole('list', { name: '旅程' })).toBeVisible()
  await expectNoSideScroll(a)
  await a.getByRole('link', { name: '設定', exact: true }).click()
  await expect(a).toHaveURL(/\/settings$/)
  await expectNoSideScroll(a)
  const save = async () => {
    const [file] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: '下載「台南行」的備份' }).click()])
    return readFileSync((await file.path())!, 'utf8')
  }
  expect(await save()).toContain('安平古堡')

  await a.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => a.evaluate(async () => !!(await caches.match('/settings')))).toBe(true)
  await a.context().setOffline(true)
  await a.reload()
  expect(await save()).toContain('安平古堡')
  await a.context().setOffline(false)
})

test('齒輪在大頭貼右邊，名字再長也不會蓋到標題', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a, { me: '名字很長很長的一位家人', whole: true })
  await a.goto('/')
  const box = async (l: Locator) => (await l.boundingBox())!
  for (const width of [360, 1280]) {
    await a.setViewportSize({ width, height: 800 })
    await expectNoSideScroll(a)
    const [title, me, gear] = [await box(a.getByRole('heading', { level: 1 })), await box(a.getByRole('link', { name: /換人/ })), await box(a.getByRole('link', { name: '設定', exact: true }))]
    expect(gear.x).toBeGreaterThanOrEqual(me.x + me.width)
    expect(gear.y).toBe(me.y)
    expect(gear.width).toBe(gear.height)
    const words = await a.getByRole('heading', { level: 1 }).evaluate((el) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      return r.getBoundingClientRect().right
    })
    expect(me.x).toBeGreaterThanOrEqual(words)
    expect(title.height).toBeLessThan(90) // 標題還是一行
  }
})

test('朋友也有齒輪；還沒登入的人沒有', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  await makeTrip(a, { name: '台南行', whole: true })
  await b.goto('/')
  await expect(b.getByLabel('家庭密碼', { exact: true })).toBeVisible()
  await expect(b.getByRole('link', { name: '設定', exact: true })).toHaveCount(0)
  await b.goto('/settings')
  await expect(b.getByText('先回首頁輸入家庭密碼')).toBeVisible()
  await visit(b, await inviteLink(a), '朋友')
  await b.goto('/')
  await b.getByRole('link', { name: '設定', exact: true }).click()
  await expect(b.getByRole('button', { name: '下載「台南行」的備份' })).toBeEnabled()
})

for (const width of [320, 390, 1280]) test(`貓趴在總覽和每一天的看板右上角，不擋到代表物和大頭貼（${width}）`, async ({ phone }) => {
  const a = await phone({ width })
  await makeTrip(a, { whole: true, others: ['乙', '丙', '丁', '戊', '己', '庚', '辛'] })
  const box = (el: Locator) => el.evaluate((e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom } })
  const check = async () => {
    await settled(a)
    const [cat, board] = [await box(a.locator('.board > .perch')), await box(a.locator('.board'))]
    expect(cat.top).toBeLessThan(board.top - 50)
    expect(cat.bottom).toBeGreaterThan(board.top + 8)
    expect(cat.left).toBeGreaterThan((board.left + board.right) / 2)
    expect(cat.right).toBeLessThan(board.right)
    for (const one of await a.locator('.head .marks > svg:visible, .head .crew li').all()) {
      const it = await box(one)
      expect(it.right <= cat.left || it.bottom <= cat.top, JSON.stringify([it, cat])).toBe(true)
    }
    await expectNoSideScroll(a)
  }
  await check()
  for (const day of [1, 3]) {
    await a.locator('.days').getByRole('button', { name: new RegExp(`第 ${day} 天`) }).click()
    await expect(a.locator('.whole')).toHaveCount(0)
    await check()
  }
})

test('日本的粉紅背景上，共用相簿看得出是一塊', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { whole: true, where: '日本' })
  const color = (css: string) => a.locator(css).first().evaluate((e) => getComputedStyle(e).backgroundColor.match(/\d+/g)!.slice(0, 3).map(Number))
  const [tile, sky] = [await color('.photos'), await color('.world')]
  expect(tile.reduce((sum, v, i) => sum + Math.abs(v - sky[i]!), 0)).toBeGreaterThan(40)
})
