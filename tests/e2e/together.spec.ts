import type { Page } from '@playwright/test'
import { addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, order, test } from './helpers'

type Phone = (opts?: { width?: number; height?: number }) => Promise<Page>

/** 甲（建立者）和乙，都開著同一趟旅程 */
async function two(phone: Phone) {
  const [a, b] = await Promise.all([phone(), phone()])
  const made = await makeTrip(a)
  await joinAs(b, made.invite, '乙')
  await expect(face(a, '乙')).toHaveAccessibleName('乙，在線')
  return { a, b, ...made }
}
const face = (page: Page, name: string) => page.getByRole('list', { name: '成員' }).getByRole('listitem').filter({ hasText: name })
const changes = (page: Page) => page.getByRole('region', { name: '最近修改' })
const settings = (page: Page) => page.getByRole('region', { name: '旅程設定' })
const openSettings = (page: Page) => page.getByRole('button', { name: '旅程設定' }).click()
const confirm = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name }).click()

test('甲新增地點，乙 2 秒內看到', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '安平古堡')
  await expect(card(b, '安平古堡')).toBeVisible({ timeout: 2000 })
  await expect(changes(b).getByText('甲加了「安平古堡」')).toBeVisible()
})

test('甲乙同時移動不同地點，兩邊順序相同，站數不變', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '一', '二', '三', '四', '五')
  await expect(card(b, '五')).toBeVisible()
  const grip = (p: Page, n: string) => card(p, n).getByRole('button', { name: /移動/ })
  await grip(a, '五').focus()
  await grip(b, '一').focus()
  await Promise.all([
    (async () => { for (let i = 0; i < 4; i++) await a.keyboard.press('ArrowUp') })(),
    (async () => { for (let i = 0; i < 3; i++) await b.keyboard.press('ArrowDown') })(),
  ])
  await expect(async () => {
    const [x, y] = [await order(a), await order(b)]
    expect(x).toEqual(y)
    expect([...x].sort()).toEqual(['一', '二', '三', '四', '五'].sort())
  }).toPass({ timeout: 5000 })
})

test('乙刪除地點，甲從最近修改復原，兩邊都回來', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '安平古堡')
  await openCard(b, '安平古堡')
  await card(b, '安平古堡').getByRole('button', { name: '刪除這個地點' }).click()
  await expect(card(a, '安平古堡')).toBeHidden()
  await changes(a).getByRole('listitem').filter({ hasText: '乙刪除了「安平古堡」' }).getByRole('button', { name: '復原' }).click()
  await expect(card(a, '安平古堡')).toBeVisible()
  await expect(card(b, '安平古堡')).toBeVisible()
  await expect(changes(a).getByRole('listitem').filter({ hasText: '乙刪除了「安平古堡」' })).toContainText('已復原')
})

test('復原後來又被改過的項目，先跳出確認', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '安平古堡')
  const stay = (p: Page) => card(p, '安平古堡').getByLabel('停留')
  await openCard(a, '安平古堡')
  await stay(a).selectOption('90')
  await openCard(b, '安平古堡')
  await expect(stay(b)).toHaveValue('90')
  await stay(b).selectOption('120')
  await expect(stay(a)).toHaveValue('120')
  const undo = () => changes(a).getByRole('listitem').filter({ hasText: '停留改成 1 小時 30 分' }).getByRole('button', { name: '復原' }).click()
  await undo()
  await confirm(a, '取消')
  await expect(stay(a)).toHaveValue('120')
  await undo()
  await confirm(a, '還是要復原')
  await expect(stay(b)).toHaveValue('60')
})

test('斷線時顯示「離線」與存檔時間、按鈕停用；恢復後看到這段期間的修改', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '安平古堡')
  await expect(card(b, '安平古堡')).toBeVisible()
  await b.context().setOffline(true)
  await expect(b.getByText(/離線中，現在看到的是.*\d{2}:\d{2} 存下來的行程/)).toBeVisible()
  await expect(b.getByRole('button', { name: '加入', exact: true })).toBeDisabled()
  await openCard(b, '安平古堡') // 離線仍然可以看詳細
  await expect(card(b, '安平古堡').getByLabel('停留')).toBeDisabled()
  await addStops(a, '赤崁樓')
  await b.waitForTimeout(500)
  await expect(card(b, '赤崁樓')).toBeHidden()
  await b.context().setOffline(false)
  await expect(card(b, '赤崁樓')).toBeVisible()
  await expect(b.getByText(/離線中/)).toBeHidden()
  await expect(b.getByRole('button', { name: '加入', exact: true })).toBeEnabled()
})

test('乙進來時甲看到乙在線，乙離開後消失', async ({ phone }) => {
  const { a, b } = await two(phone)
  await expect(face(b, '甲')).toHaveAccessibleName('甲，在線')
  await expect(face(a, '丙')).toHaveAccessibleName('丙，還沒加入')
  await b.close()
  await expect(face(a, '乙')).toHaveAccessibleName('乙', { timeout: 10_000 })
})

test('建立者移除乙，乙的畫面顯示「你已經不在這趟旅程」，舊連結也失效', async ({ phone }) => {
  const { a, b, invite, tripUrl } = await two(phone)
  await openSettings(a)
  await settings(a).getByRole('button', { name: '移除乙' }).click()
  await confirm(a, '移除')
  await expect(b.getByText('你已經不在這趟旅程')).toBeVisible()
  await expect(face(a, '乙')).toBeHidden()
  const c = await phone()
  await c.goto(invite)
  await expect(c.getByText('這條連結已經換新了，請家人再傳一次')).toBeVisible()
  await c.goto(await settings(a).getByLabel('邀請連結').inputValue())
  await expect(c.getByRole('radio', { name: '丙' })).toBeVisible()
  await c.goto(tripUrl)
  await expect(c.getByText('你已經不在這趟旅程')).toBeVisible()
})

test('換新連結、改名字、換大頭貼、加人、刪除旅程可以操作', async ({ phone }) => {
  const { a, b, invite } = await two(phone)
  await openSettings(a)
  const box = settings(a)
  await box.getByRole('button', { name: '換新連結' }).click()
  await confirm(a, '換新連結')
  await expect(box.getByLabel('邀請連結')).not.toHaveValue(invite)

  await box.getByLabel('乙的名字').fill('乙乙')
  await expect(face(b, '乙乙')).toBeVisible()
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  await box.getByLabel('乙乙的大頭貼').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(face(b, '乙乙').locator('img')).toBeVisible()
  await box.getByLabel('新成員的名字').fill('丁')
  await box.getByRole('button', { name: '加這位家人' }).click()
  await expect(face(b, '丁')).toBeVisible()

  await box.getByRole('button', { name: '刪除旅程' }).click()
  await confirm(a, '刪除旅程')
  await a.waitForURL((u) => u.pathname === '/')
  await expect(a.getByText('還沒有旅程')).toBeVisible()
  await expect(b.getByText('你已經不在這趟旅程')).toBeVisible()
})

test('非建立者只能改自己的名字，看不到管理按鈕', async ({ phone }) => {
  const { a, b } = await two(phone)
  await openSettings(b)
  const box = settings(b)
  await box.getByLabel('乙的名字').fill('小乙')
  await expect(face(a, '小乙')).toBeVisible()
  await expect(box.getByLabel('甲的名字')).toHaveCount(0)
  for (const name of [/移除/, '換新連結', '刪除旅程', '加這位家人']) await expect(box.getByRole('button', { name })).toHaveCount(0)
})

for (const width of [360, 390, 1280])
  test(`設定和最近修改在寬度 ${width} 沒有橫向捲動`, async ({ phone }) => {
    const a = await phone({ width })
    const long = 'W'.repeat(40)
    await makeTrip(a, { me: long, others: ['很長的名字'.repeat(8), '丙'] })
    await addStops(a, long)
    await openSettings(a)
    await expect(settings(a).getByRole('button', { name: '刪除旅程' })).toBeVisible()
    await expectNoSideScroll(a)
  })
