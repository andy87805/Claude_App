import type { Page } from '@playwright/test'
import { addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, order, test, openChanges, openMore } from './helpers'

type Phone = (opts?: { width?: number; height?: number }) => Promise<Page>

/** 家人甲和乙，都開著同一趟旅程 */
async function two(phone: Phone) {
  const [a, b] = await Promise.all([phone(), phone()])
  const made = await makeTrip(a)
  await joinAs(b, made.family, '乙')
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
  await expect(changes(b).getByText('甲加了「安平古堡」')).toHaveCount(0) // 平常收起來
  await openChanges(b)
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
  await openMore(card(b, '安平古堡'))
  await card(b, '安平古堡').getByRole('button', { name: '刪除這個地點' }).click()
  await expect(card(a, '安平古堡')).toBeHidden()
  await openChanges(a)
  await changes(a).getByRole('listitem').filter({ hasText: '乙刪除了「安平古堡」' }).getByRole('button', { name: '復原' }).click()
  await expect(card(a, '安平古堡')).toBeVisible()
  await expect(card(b, '安平古堡')).toBeVisible()
  await expect(changes(a).getByRole('listitem').filter({ hasText: '乙刪除了「安平古堡」' })).toContainText('已復原')
})

test('復原後來又被改過的項目，先跳出確認', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '安平古堡')
  const time = (p: Page) => card(p, '安平古堡').getByLabel('時間（選填）')
  await openCard(a, '安平古堡')
  await time(a).fill('10:00')
  await openCard(b, '安平古堡')
  await expect(time(b)).toHaveValue('10:00')
  await time(b).fill('12:00')
  await expect(time(a)).toHaveValue('12:00')
  const undo = () => changes(a).getByRole('listitem').filter({ hasText: '時間改成 10:00' }).getByRole('button', { name: '復原' }).click()
  await openChanges(a)
  await undo()
  await confirm(a, '取消')
  await expect(time(a)).toHaveValue('12:00')
  await undo()
  await confirm(a, '還是要復原')
  await expect(time(b)).toHaveValue('')
})

test('斷線時照樣能改，標「等著送出」；恢復後自動送出，也看到這段期間的修改', async ({ phone }) => {
  const { a, b } = await two(phone)
  await addStops(a, '安平古堡')
  await expect(card(b, '安平古堡')).toBeVisible()
  await b.context().setOffline(true)
  await expect(b.getByText(/沒有網路，照樣可以改.*\d{2}:\d{2} 的行程/)).toBeVisible()
  await openCard(b, '安平古堡')
  await card(b, '安平古堡').getByLabel('時間（選填）').fill('10:30')
  await expect(card(b, '安平古堡')).toContainText('等著送出')
  await expect(card(b, '安平古堡').getByRole('button', { name: '在地圖上標出位置' })).toBeDisabled()
  await addStops(b, '林百貨')
  await expect(b.getByText(/有 2 項等著送出/)).toBeVisible()
  await expectNoSideScroll(b)
  await addStops(a, '赤崁樓')
  await b.waitForTimeout(500)
  await expect(card(b, '赤崁樓')).toBeHidden()
  await b.context().setOffline(false)
  await expect(card(b, '赤崁樓')).toBeVisible()
  await expect(b.getByText(/照樣可以改|等著送出/)).toHaveCount(0)
  await expect(card(a, '林百貨')).toBeVisible()
  await openCard(a, '安平古堡')
  await expect(card(a, '安平古堡').getByLabel('時間（選填）')).toHaveValue('10:30')
})

test('乙進來時甲看到乙在線，乙離開後消失', async ({ phone }) => {
  const { a, b } = await two(phone)
  await expect(face(b, '甲')).toHaveAccessibleName('甲，在線')
  await expect(face(a, '丙')).toHaveAccessibleName('丙')
  await b.close()
  await expect(face(a, '乙')).toHaveAccessibleName('乙', { timeout: 10_000 })
})

for (const width of [360, 390, 1280])
  test(`設定和最近修改在寬度 ${width} 沒有橫向捲動`, async ({ phone }) => {
    const a = await phone({ width })
    const long = 'W'.repeat(40)
    await makeTrip(a, { me: long, others: ['很長的名字'.repeat(8), '丙'] })
    await addStops(a, long)
    await openChanges(a)
    await openSettings(a)
    await expect(settings(a).getByRole('button', { name: '刪除旅程' })).toBeVisible()
    await expectNoSideScroll(a)
  })
