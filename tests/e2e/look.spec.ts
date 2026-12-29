import type { Page } from '@playwright/test'
import { addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, openDay, settled, order, setLeg, taiwan, test, openChanges, openMore } from './helpers'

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

test('往下捲時，返回按鈕和旅程名稱留在最上面，不擋到打開的行程', async ({ phone }) => {
  const long = '一二三四五六七八九十'.repeat(4)
  const a = await phone({ width: 360 })
  await makeTrip(a, { name: long })
  await addStops(a, '一', '二', '三', '四', '五', '六')
  const name = a.getByRole('heading', { level: 1, name: long })
  const back = a.getByRole('link', { name: '回到旅程列表' })
  await a.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await expect.poll(() => a.evaluate(() => scrollY)).toBeGreaterThan(600)
  await expect(name).toBeInViewport({ ratio: 1 })
  await expect(back).toBeInViewport({ ratio: 1 })
  // 名字再長也不會佔掉太多畫面
  const bar = (await a.locator('.bar').boundingBox())!
  expect(bar.y).toBe(0)
  expect(bar.height).toBeLessThanOrEqual(72)
  // 用鍵盤走回上面的行程時，不會被蓋住
  const first = card(a, '一').locator('button[aria-expanded]')
  await first.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  expect((await first.boundingBox())!.y).toBeGreaterThanOrEqual(bar.height)
  await back.click()
  await expect(a).toHaveURL(/\/$/)
})

for (const width of [320, 360, 375, 393, 430, 700, 1280]) {
  test(`${width} 寬度：點哪一天、滑到哪裡，每一格都完整`, async ({ phone }) => {
    const a = await phone({ width, calm: true })
    await makeTrip(a, { end: '2027-02-24' })
    const rail = a.locator('.rail')
    /** 只露出一部分的、字超出格子的；以及露出幾格 */
    const look = () => rail.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const tabs = [...el.querySelectorAll('button')].map((b) => ({ name: b.textContent, b: b.getBoundingClientRect(), text: b.querySelector('b')!.getBoundingClientRect() }))
      const seen = tabs.filter(({ b }) => b.right > box.left + 1 && b.left < box.right - 1)
      return { cut: seen.filter(({ b }) => b.left < box.left - 1 || b.right > box.right + 1).map((t) => t.name), tight: tabs.filter(({ b, text }) => text.width > b.width - 6).map((t) => t.name), seen: seen.length }
    })
    const whole = async () => {
      await expect.poll(async () => (await look()).cut).toEqual([])
      const { tight, seen } = await look()
      expect(tight).toEqual([])
      expect(seen).toBeGreaterThanOrEqual(3)
    }
    await whole()
    for (const n of [1, 2, 3, 4, 7, 10, 14, 15, 6]) {
      const day = a.getByRole('button', { name: new RegExp(`^第 ${n} 天`) })
      await day.evaluate((el: HTMLElement) => el.click())
      await expect(day).toHaveAttribute('aria-current', 'date')
      await whole()
      await expect(day).toBeInViewport({ ratio: 0.98 })
    }
    for (const by of [50, 130, -95]) {
      await rail.evaluate((el, by) => el.scrollBy(by, 0), by)
      await whole()
    }
    await expectNoSideScroll(a)
  })
}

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

test('寬螢幕：行程在左，貓咪和地圖在右', async ({ phone }) => {
  const a = await phone({ width: 1280 })
  await makeTrip(a)
  const left = async (name: string) => Math.round((await a.locator(`.grid > .${name}`).boundingBox())!.x)
  await addStops(a, '安平古堡')
  await expect(a.locator('.route')).toBeVisible()
  await settled(a)
  expect(await left('hero')).toBeGreaterThan(await left('list'))
  expect(await left('route')).toBe(await left('hero'))
})

test('寬螢幕：看板、天氣、行程緊緊接著，中間不會空一大塊', async ({ phone }) => {
  const a = await phone({ width: 1280 })
  await makeTrip(a, { start: taiwan(0), end: taiwan(2) }) // 旅行當天主角卡多一個蓋章按鈕，最高
  await addStops(a, '安平古堡')
  await settled(a)
  const box = async (name: string) => (await a.locator(`.grid > .${name}`).boundingBox())!
  const [board, sky, list] = [await box('board'), await box('weather'), await box('list')]
  expect(sky.y - (board.y + board.height)).toBeLessThan(16)
  expect(list.y - (sky.y + sky.height)).toBeLessThan(16)
})

test('最窄的手機：自動填的說明不會跑出按鈕，路段的按鈕不換行，抵達時間看得完整', async ({ phone }) => {
  const a = await phone({ width: 320, height: 640 })
  await makeTrip(a)
  await addStops(a, '安平古堡', '度小月')
  for (const chip of await card(a, '度小月').locator('.leg .chip').all()) expect((await chip.boundingBox())!.height).toBeLessThan(46)
  await a.getByRole('button', { name: '新增行程' }).click()
  const form = a.getByRole('dialog', { name: '新增行程' })
  const read = form.locator('.read-button')
  const [outer, inner] = [(await read.boundingBox())!, (await read.locator('small').boundingBox())!]
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height)
  await form.getByRole('radio', { name: '交通' }).check()
  await form.getByLabel('名稱').fill('夜間巴士')
  await form.getByLabel('出發').fill('23:30')
  await form.getByLabel('抵達').fill('02:30')
  await form.getByRole('button', { name: '加入行程' }).click()
  const lands = card(a, '夜間巴士').getByText('次日 02:30 抵達')
  expect(await lands.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
})

test('主角卡顯示第一站，按貓不會改到行程', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  const hero = a.locator('.hero')
  await expect(hero).toContainText('這天還沒有地點')
  await expect(hero).toContainText(/還有 \d+ 天出發/)
  await addStops(a, '安平古堡', '赤崁樓')
  await expect(hero.getByTestId('next')).toHaveText('安平古堡')
  await expect(hero.locator('.when')).not.toContainText(':')
  const before = await order(a)
  await hero.getByRole('button', { name: '摸摸布偶貓' }).click()
  expect(await order(a)).toEqual(before)
  await card(a, '安平古堡').getByRole('button', { name: /移動/ }).press('ArrowDown')
  await expect(hero.getByTestId('next')).toHaveText('赤崁樓')
})

test('換貼紙，家人的手機也跟著換；可以只用鍵盤', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await addStops(a, '安平古堡')
  await joinAs(b, family, '乙')
  await openCard(a, '安平古堡')
  await openMore(card(a, '安平古堡'))
  const button = card(a, '安平古堡').getByRole('button', { name: '貼紙：古蹟，點一下更換' })
  await button.click()
  const choices = card(a, '安平古堡').getByRole('group', { name: '選一張貼紙' })
  await expect(choices.getByRole('button')).toHaveCount(24)
  await expect(choices.getByRole('button', { name: '古蹟' })).toHaveAttribute('aria-pressed', 'true')
  await expectNoSideScroll(a)
  await a.keyboard.press('Escape')
  await expect(choices).toBeHidden()
  await expect(button).toBeFocused()

  await a.keyboard.press('Enter')
  await choices.getByRole('button', { name: '海邊' }).press('Enter')
  await expect(choices).toBeHidden()
  await expect(card(a, '安平古堡').getByRole('button', { name: '貼紙：海邊，點一下更換' })).toBeFocused()
  await openCard(b, '安平古堡')
  await openMore(card(b, '安平古堡'))
  await expect(card(b, '安平古堡').getByRole('button', { name: '貼紙：海邊，點一下更換' })).toBeVisible()
})

test('換位置的動畫還沒播完就再拖一次，順序仍然正確', async ({ phone }) => {
  const a = await phone({ height: 1600 })
  await makeTrip(a)
  await addStops(a, '一', '二', '三')
  const drag = async (name: string, onto: string) => {
    const grip = (await card(a, name).getByRole('button', { name: /移動/ }).boundingBox())!
    await a.mouse.move(grip.x + 20, grip.y + 20)
    await a.mouse.down()
    const goal = (await card(a, onto).locator('.card').boundingBox())! // 按下時滑動會停住，看著停好的位置拖
    await a.mouse.move(grip.x + 20, goal.y + goal.height / 2, { steps: 4 })
    await a.mouse.up()
  }
  await drag('三', '一')
  expect(await order(a)).toEqual(['三', '一', '二'])
  expect(await a.evaluate(() => document.querySelector('.stops')!.getAnimations({ subtree: true }).length), '還在滑動').toBeGreaterThan(0)
  await a.evaluate(() => document.querySelector('.stops')!.getAnimations({ subtree: true }).forEach((x) => (x.playbackRate = 0.05)))
  await drag('二', '三') // 滑動中的卡會交錯，拖疊在最上面的那張
  expect(await order(a)).toEqual(['二', '三', '一'])
  await expect.poll(() => a.evaluate(() => [...document.querySelectorAll('.stops li')].every((li) => getComputedStyle(li).transform === 'none'))).toBe(true)
})

/** 看板第二行目前的字 */
const boardNews = (page: Page) =>
  page.locator('.board .small').evaluate((row) => [...row.querySelectorAll('.cell')].map((c) => (c.querySelector('.t')!.textContent === c.querySelector('.u')!.textContent ? c.querySelector('.t')!.textContent : '?')).join('').trim())
/** 從現在開始數大頭貼飛了幾次 */
const countFlights = (page: Page) =>
  page.evaluate(() => {
    const w = window as Window & { flights?: number }
    w.flights = 0
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => (n as HTMLElement).className === 'fly' && w.flights!++))).observe(document.body, { childList: true })
  })
const flights = (page: Page) => page.evaluate(() => (window as Window & { flights?: number }).flights)

async function pair(phone: (o?: { calm?: boolean; height?: number }) => Promise<Page>, opts: { calm?: boolean; height?: number } = {}) {
  const [a, b] = [await phone(opts), await phone()]
  const { family } = await makeTrip(a)
  await addStops(a, '安平古堡', '赤崁樓')
  await joinAs(b, family, '乙')
  await expect(a.getByRole('listitem', { name: '乙，在線' })).toBeVisible()
  await countFlights(a)
  return [a, b] as const
}

test('乙改了地點：甲的看板說明，那張卡貼上乙的大頭貼', async ({ phone }) => {
  const [a, b] = await pair(phone, { height: 1600 })
  await card(b, '赤崁樓').getByRole('button', { name: /移動/ }).press('ArrowUp')
  await expect.poll(() => boardNews(a)).toBe('乙移動赤崁樓')
  await expect(card(a, '赤崁樓').locator('.badge')).toHaveText('乙')
  await expect(a.locator('.badge')).toHaveCount(1)
  expect(await flights(a)).toBe(1)
  await expect(a.locator('.fly')).toHaveCount(0)
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect.poll(() => boardNews(a)).toBe('第2天')
})

test('乙連續改同一個地點，大頭貼只飛一次', async ({ phone }) => {
  const [a, b] = await pair(phone, { height: 1600 })
  await openCard(b, '安平古堡')
  await openChanges(a)
  for (const time of ['10:00', '10:30', '11:00']) {
    await card(b, '安平古堡').getByLabel('時間（選填）').fill(time)
    await expect(a.getByRole('list').getByText(`時間改成 ${time}`).first()).toBeVisible()
  }
  await expect(card(a, '安平古堡').locator('.badge')).toBeVisible()
  expect(await flights(a)).toBe(1)
})

test('被改的卡不在畫面上時，不會自己捲動，只有看板翻動', async ({ phone }) => {
  const [a, b] = await pair(phone, { height: 500 })
  await a.evaluate(() => scrollTo(0, 0))
  await card(b, '赤崁樓').getByRole('button', { name: /移動/ }).press('ArrowUp')
  await expect.poll(() => boardNews(a)).toBe('乙移動赤崁樓')
  expect(await a.evaluate(() => scrollY)).toBe(0)
  expect(await flights(a)).toBe(0)
  await expect(card(a, '赤崁樓').locator('.badge')).toHaveCount(1)
})

test('減少動態效果：什麼都不動，內容都正確', async ({ phone }) => {
  const [a, b] = await pair(phone, { calm: true, height: 1600 })
  const still = () => a.evaluate(() => document.getAnimations().length)
  expect(await still()).toBe(0)
  await card(b, '赤崁樓').getByRole('button', { name: /移動/ }).press('ArrowUp')
  await expect(card(a, '赤崁樓').locator('.badge')).toHaveText('乙')
  expect(await boardNews(a)).toBe('乙移動赤崁樓')
  expect(await order(a)).toEqual(['赤崁樓', '安平古堡'])
  expect([await still(), await flights(a)]).toEqual([0, 0])
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  expect(await boardNews(a)).toBe('第2天')
  expect(await still()).toBe(0)
})

test('當天設定開關只會有一個，換天後改的是新的那天', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  const title = a.getByLabel('當天標題')
  await openDay(a)
  await title.fill('第一天標題')
  await title.blur()
  await openDay(a)
  await expect(title).toHaveCount(0)
  await openDay(a)
  await expect(title).toHaveCount(1)
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect(title).toHaveCount(1)
  await expect(title).toHaveValue('')
  await title.fill('海邊的一天')
  await title.blur()
  await a.getByRole('button', { name: /^第 1 天/ }).click()
  await expect(title).toHaveValue('第一天標題')
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect(title).toHaveValue('海邊的一天')
})

test('家人新增地點，大頭貼剛好落在貼上的位置', async ({ phone }) => {
  const [a, b] = await pair(phone, { height: 1600 })
  await a.evaluate(() => {
    const w = window as Window & { last?: number[] }
    const watch = () => {
      const box = document.querySelector('.fly')?.getBoundingClientRect()
      if (box) w.last = [box.left + box.width / 2, box.top + box.height / 2]
      requestAnimationFrame(watch)
    }
    watch()
  })
  await addStops(b, '花園夜市')
  const badge = card(a, '花園夜市').locator('.badge')
  await expect(badge).toBeVisible()
  await a.waitForTimeout(700)
  const box = (await badge.boundingBox())!
  const [x, y] = await a.evaluate(() => (window as Window & { last?: number[] }).last!)
  expect(Math.hypot(x! - box.x - box.width / 2, y! - box.y - box.height / 2)).toBeLessThan(12)
})
