import type { Page } from '@playwright/test'
import { addStops, card, doubleTap, expect, expectNoSideScroll, joinAs, makeTrip, openCard, setLeg, taiwan, test } from './helpers'

const hero = (p: Page) => p.locator('.hero')
const passport = (p: Page) => p.getByRole('region', { name: '蓋章護照' })
const fold = (p: Page) => passport(p).getByRole('button', { name: /^蓋章護照/ })
const stamp = (p: Page) => hero(p).getByRole('button', { name: '到了，蓋章' })

/** 昨天到明天的旅程，今天有兩站 */
async function onTheRoad(phone: (o?: { calm?: boolean; width?: number }) => Promise<Page>, opts: { calm?: boolean; width?: number } = {}) {
  const [a, b] = [await phone(opts), await phone()]
  const { family } = await makeTrip(a, { start: taiwan(-1), end: taiwan(1) })
  await addStops(a, '安平古堡', '赤崁樓')
  await setLeg(a, '赤崁樓', 30)
  await joinAs(b, family, '乙')
  return [a, b] as const
}

for (const calm of [false, true]) {
  test(`到了就蓋章，貓往下一站走，全家都看得到${calm ? '（減少動態效果）' : ''}`, async ({ phone }) => {
    const [a, b] = await onTheRoad(phone, { calm })
    await expect(hero(a).getByTestId('next')).toHaveText('安平古堡')
    // 平常收起來，還是看得到蓋了幾個
    await expect(fold(a)).toHaveAttribute('aria-expanded', 'false')
    await expect(passport(a)).toContainText('0 / 2')
    await expect(passport(a).getByRole('button')).toHaveCount(1)
    await fold(a).click()
    await stamp(b).click()
    await expect(hero(b).getByTestId('next')).toHaveText('赤崁樓')
    await expect(hero(b)).toContainText('開車 30 分')
    await expect(hero(a).getByTestId('next')).toHaveText('赤崁樓', { timeout: 2000 })
    await expect(passport(a)).toContainText('1 / 2')
    await expect(passport(a).getByRole('button', { name: '安平古堡，蓋過章了' })).toBeVisible()
    await expect(a.getByText('乙在「安平古堡」蓋章了').first()).toBeAttached()
    await stamp(a).click()
    await expect(hero(a)).toContainText('今天都走完了')
    await expect(stamp(a)).toHaveCount(0)
    await expect(passport(b)).toContainText('2 / 2')
    await expect(a.locator('.fly')).toHaveCount(0)
    await fold(a).click()
    await expect(passport(a).getByRole('button')).toHaveCount(1)
  })
}

test('蓋錯了可以取消；還沒到的日子不能蓋', async ({ phone }) => {
  const [a] = await onTheRoad(phone, { width: 360 })
  await stamp(a).click()
  await openCard(a, '安平古堡')
  await card(a, '安平古堡').getByRole('button', { name: '取消蓋章' }).click()
  await expect(passport(a)).toContainText('0 / 2')
  await expect(hero(a).getByTestId('next')).toHaveText('安平古堡')
  await card(a, '安平古堡').getByRole('button', { name: '到了，蓋章' }).click()
  await expect(passport(a)).toContainText('1 / 2')
  await expectNoSideScroll(a)

  await a.getByRole('button', { name: /^第 3 天/ }).click()
  await addStops(a, '花園夜市')
  await expect(hero(a).getByTestId('next')).toHaveText('花園夜市')
  await expect(stamp(a)).toHaveCount(0)
  await openCard(a, '花園夜市')
  await expect(card(a, '花園夜市').getByRole('button', { name: /蓋章/ })).toHaveCount(0)

  // 從護照點一站，會換到那天並打開
  await fold(a).click()
  await expectNoSideScroll(a)
  await passport(a).getByRole('button', { name: /赤崁樓/ }).click()
  await expect(a.getByRole('button', { name: /^第 2 天/ })).toHaveAttribute('aria-current', 'date')
  await expect(card(a, '赤崁樓').getByRole('button', { name: /詳細/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(card(a, '赤崁樓').getByRole('button', { name: /詳細/ })).toBeInViewport()
})

test('旅程還沒開始：倒數，不能蓋章；離線時照樣能蓋章', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(5), end: taiwan(6) })
  await addStops(a, '安平古堡')
  await expect(hero(a)).toContainText('還有 5 天出發')
  await expect(stamp(a)).toHaveCount(0)

  const [c] = await onTheRoad(phone)
  await c.context().setOffline(true)
  await stamp(c).click()
  await expect(c.getByText('有 1 項等著送出')).toBeVisible()
})

test('連點兩下只蓋一個章；家人剛蓋完，我慢一拍按下去也不會蓋到下一站', async ({ phone }) => {
  const [a, b] = await onTheRoad(phone)
  await addStops(a, '花園夜市')
  await hero(a).locator('.stamp-button').evaluate((el: HTMLElement) => { el.click(); setTimeout(() => el.click(), 120) })
  // 乙的畫面一換到下一站就馬上按
  await b.evaluate(() => new Promise<void>((done) => {
    const name = document.querySelector('[data-testid=next]')!
    const watch = new MutationObserver(() => { if (name.textContent === '赤崁樓') { watch.disconnect(); document.querySelector<HTMLElement>('.hero .stamp-button')!.click(); done() } })
    watch.observe(name, { childList: true, characterData: true, subtree: true })
  }))
  await a.waitForTimeout(700)
  await expect(passport(a)).toContainText('1 / 3')
  await expect(hero(a).getByTestId('next')).toHaveText('赤崁樓')
  // 停一下之後可以正常蓋下一站
  await stamp(a).click()
  await expect(passport(a)).toContainText('2 / 3')
})

test('在行程卡上連點兩下，不會蓋了又取消', async ({ phone }) => {
  const [a] = await onTheRoad(phone)
  await openCard(a, '安平古堡')
  await doubleTap(a, card(a, '安平古堡').getByRole('button', { name: '到了，蓋章' }))
  await expect(passport(a)).toContainText('1 / 2')
})
