import type { Page } from '@playwright/test'
import { addStops, doubleTap, expect, expectNoSideScroll, joinAs, makeTrip, test } from './helpers'

const board = (p: Page) => p.locator('.board')
const luggage = (p: Page) => p.locator('.luggage')
const item = (p: Page, name: string) => p.getByRole('checkbox', { name, exact: true })
const items = (p: Page) => p.getByRole('checkbox').allTextContents()
const common = (p: Page, name: string) => p.getByRole('group', { name: '常帶的東西' }).getByRole('button', { name, exact: true })
const goPack = async (p: Page) => {
  await p.getByRole('button', { name: '打包', exact: true }).click()
  await expect(luggage(p)).toBeVisible()
}
const add = async (p: Page, ...names: string[]) => {
  for (const name of names) {
    await p.getByLabel('想帶什麼？').fill(name)
    await p.getByLabel('想帶什麼？').press('Enter')
  }
}
/** 看板的字是一格一格的 */
const boardText = (p: Page) => board(p).evaluate((el) => [...el.querySelectorAll('.t')].map((c) => c.textContent).join('').replace(/\s/g, ''))

for (const calm of [false, true]) {
  test(`自己的清單：勾選、新增、常用的、刪除${calm ? '（減少動態效果）' : ''}`, async ({ phone }) => {
    const a = await phone({ calm })
    await makeTrip(a)
    await goPack(a)
    await expect.poll(() => boardText(a)).toBe('打包行李還有3樣沒裝')
    await expect(luggage(a)).toContainText('0 / 3')
    await expect(luggage(a).locator('.in-case')).toBeVisible()
    await expect(a.locator('.hero')).toHaveCount(0)

    await item(a, '充電器').click()
    await expect(item(a, '充電器')).toBeChecked()
    await expect(luggage(a)).toContainText('1 / 3')
    await add(a, '泳鏡')
    expect((await items(a))[3]).toBe('泳鏡')
    await common(a, '雨傘').click()
    await expect(item(a, '雨傘')).toBeVisible()
    await expect(common(a, '雨傘')).toHaveCount(0)
    await add(a, ' 泳鏡 ')
    await expect(a.getByText('「泳鏡」已經在清單裡了')).toBeVisible()
    await expect(item(a, '泳鏡')).toHaveCount(1)
    await a.getByRole('button', { name: '刪除雨傘' }).click()
    await expect(item(a, '雨傘')).toHaveCount(0)
    await expect(common(a, '雨傘')).toBeVisible()
    await expect(luggage(a)).toContainText('1 / 4')
    await expect(a.locator('.fly')).toHaveCount(0)

    await a.waitForTimeout(500)
    await a.reload()
    await goPack(a)
    await expect(luggage(a)).toContainText('1 / 4')
    await expect(item(a, '充電器')).toBeChecked()
  })
}

test('家人看得到我的清單，但不能改；按日期回到行程', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { invite } = await makeTrip(a)
  await addStops(a, '安平古堡')
  await joinAs(b, invite, '乙')
  await goPack(a)
  await add(a, '泳鏡')
  await item(a, '泳鏡').click()
  await a.waitForTimeout(500)

  await b.getByRole('button', { name: /^第 2 天/ }).click()
  await goPack(b)
  await expect(luggage(b)).toContainText('0 / 3')
  const face = b.getByRole('button', { name: /^甲/ })
  await expect(face).toContainText('1 / 4')
  await face.click()
  await expect(luggage(b)).toContainText('甲的行李')
  await expect(b.getByText('只能看')).toBeVisible()
  const list = b.locator('.pack-list')
  await expect(list.getByRole('listitem').filter({ hasText: '泳鏡' })).toContainText('裝好了')
  await expect(list.locator('button, input, [role=checkbox]')).toHaveCount(0)

  await item(a, '充電器').click()
  await expect(luggage(b)).toContainText('2 / 4', { timeout: 2000 })
  await b.getByRole('button', { name: /^乙/ }).click()
  await expect(item(b, '充電器')).not.toBeChecked()

  await expect(a.getByText('裝好了')).toHaveCount(0)
  await b.getByRole('button', { name: /^第 1 天/ }).click()
  await expect(b.locator('.hero').getByTestId('next')).toHaveText('安平古堡')
  await expect(b.locator('.changes-tile')).not.toContainText('泳鏡')
})

test('連續快速打勾，每一樣只送一次，全部裝好', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await goPack(a)
  await add(a, '泳鏡', '泳衣')
  await a.waitForTimeout(600)
  const sent: string[] = []
  a.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/rpc/apply_op')) sent.push(r.postData()!) })
  await a.evaluate(() => document.querySelectorAll<HTMLElement>('[role=checkbox]').forEach((el) => el.click()))
  await expect(luggage(a)).toContainText('5 / 5')
  await expect.poll(() => boardText(a)).toBe('打包行李全部裝好了')
  await expect.poll(() => sent.length).toBe(5)
  await a.waitForTimeout(600)
  expect(sent.length).toBe(5)
  await a.reload()
  await goPack(a)
  await expect(luggage(a)).toContainText('5 / 5')
})

test('很多樣、很長的名稱不會破版；離線時只能看', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a)
  await goPack(a)
  await add(a, '很長的名稱'.repeat(8), 'Supercalifragilisticexpialidocious-bag-1', ...Array.from({ length: 55 }, (_, i) => `東西${i}`))
  await expect(luggage(a)).toContainText('0 / 60')
  await expectNoSideScroll(a)
  await a.setViewportSize({ width: 1280, height: 900 })
  await expectNoSideScroll(a)

  await a.context().setOffline(true)
  await expect(item(a, '東西3')).toBeDisabled()
  await expect(a.getByRole('button', { name: '刪除東西3', exact: true })).toBeDisabled()
  await expect(common(a, '雨傘')).toBeDisabled()
  await expect(a.getByRole('button', { name: '加入', exact: true })).toBeDisabled()
})

test('清單刪光了，也能重新加', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await goPack(a)
  for (let n = 3; n > 0; n--) {
    await a.getByRole('button', { name: /^刪除/ }).first().click()
    await expect(a.getByRole('checkbox')).toHaveCount(n - 1)
  }
  await expect(luggage(a)).toContainText('0 / 0')
  await expect.poll(() => boardText(a)).toBe('打包行李清單還是空的')
  await common(a, '牙刷').click()
  await expect(luggage(a)).toContainText('0 / 1')
})

test('連點兩下刪除，只刪一樣', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await goPack(a)
  await doubleTap(a, a.getByRole('button', { name: '刪除證件' }))
  expect(await items(a)).toEqual(['充電器', '換洗衣物'])
})

for (const calm of [false, true]) {
  test(`十天的旅程，切到打包也看得到選了哪一格${calm ? '（減少動態效果）' : ''}`, async ({ phone }) => {
    const a = await phone({ calm })
    await makeTrip(a, { end: '2027-02-19' })
    await goPack(a)
    await expect.poll(() => a.evaluate(() => {
      const [puck, tab] = ['.puck', '.to-pack'].map((s) => document.querySelector(s)!.getBoundingClientRect().left)
      return Math.abs(puck! - tab!)
    })).toBeLessThan(2)
    await a.getByRole('button', { name: /^第 10 天/ }).click()
    await expect(a.locator('.luggage')).toHaveCount(0)
  })
}

test('剛產生的救援碼，去打包頁再回來還在', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await a.getByRole('button', { name: '旅程設定' }).click()
  await a.getByRole('button', { name: /救援碼/ }).click()
  await a.getByRole('dialog').getByRole('button', { name: /產生|換/ }).click()
  const code = await a.getByTestId('recovery').textContent()
  await goPack(a)
  await a.getByRole('button', { name: /^第 1 天/ }).click()
  await expect(a.getByTestId('recovery')).toHaveText(code!)
})
