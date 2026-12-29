import type { Page } from '@playwright/test'
import { addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, test } from './helpers'

const tile = (p: Page) => p.getByRole('region', { name: '行事曆和相簿' })

test('展開地點只看得到常用的，其他收在「更多」裡', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a)
  await addStops(a, '安平古堡')
  await openCard(a, '安平古堡')
  const box = card(a, '安平古堡')
  for (const name of ['刪除這個地點', '加照片', /^貼紙/]) await expect(box.getByRole('button', { name })).toHaveCount(0)
  await expect(box.getByRole('button', { name: '在地圖上標出位置' })).toBeVisible()
  await box.getByRole('button', { name: '更多' }).click()
  for (const name of ['刪除這個地點', '加照片', /^貼紙/]) await expect(box.getByRole('button', { name })).toBeVisible()
  await expectNoSideScroll(a)
  await box.getByRole('button', { name: '收起', exact: true }).click()
  await expect(box.getByLabel('移到別天')).toHaveCount(0)
})

test('帳目的分類自動猜、可以改；看得到花在哪裡、每個人花了多少', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a, { whole: true })
  const purse = a.getByRole('region', { name: '記帳分帳' })
  const add = async (name: string, amount: string, guess: string, pick?: string) => {
    await purse.getByRole('button', { name: '記一筆' }).click()
    const form = a.getByRole('dialog', { name: '記一筆' })
    await form.getByLabel('金額').fill(amount)
    await form.getByLabel('買了什麼').fill(name)
    await expect(form.getByRole('radio', { name: guess })).toBeChecked()
    if (pick) await form.getByRole('radio', { name: pick }).check()
    if (pick) await form.getByLabel('買了什麼').fill(`${name}和晚餐`)
    if (pick) await expect(form.getByRole('radio', { name: pick })).toBeChecked()
    await expectNoSideScroll(a)
    await form.getByRole('button', { name: '存起來' }).click()
  }
  await add('計程車', '600', '交通')
  await add('導覽', '300', '其他', '門票玩樂')
  await purse.getByRole('button', { name: '看帳目' }).click()
  const where = a.getByRole('region', { name: '花在哪裡' })
  await expect(where.getByRole('listitem')).toHaveText([/交通67%600 元/, /門票玩樂33%300 元/])
  const people = a.getByRole('region', { name: '每個人花了多少' })
  await expect(people.getByRole('listitem')).toHaveText([/甲先付了 900 元300 元/, /乙300 元/, /丙300 元/])
  await expectNoSideScroll(a)
})

test('共用相簿：貼錯會說明，貼好後家人點了就打開；可以拿掉', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  const { family } = await makeTrip(a, { whole: true })
  await joinAs(b, family, '乙', true)
  await tile(a).getByRole('button', { name: '放共用相簿的連結' }).click()
  const box = a.getByRole('dialog', { name: '共用相簿' })
  await box.getByLabel('相簿的分享連結').fill('https://example.com/x')
  await box.getByRole('button', { name: '存起來' }).click()
  await expect(box.getByRole('alert')).toContainText('Google 相簿或 iCloud')
  await expectNoSideScroll(a)
  await box.getByLabel('相簿的分享連結').fill(' https://photos.app.goo.gl/AbC123 ')
  await box.getByRole('button', { name: '存起來' }).click()
  await expect(box).toBeHidden()
  await expect(tile(b).getByRole('link', { name: '打開共用相簿' })).toHaveAttribute('href', 'https://photos.app.goo.gl/AbC123')
  await expectNoSideScroll(b)
  await tile(b).getByRole('button', { name: '改共用相簿的連結' }).click()
  await b.getByRole('button', { name: '拿掉連結' }).click()
  await expect(tile(a).getByRole('button', { name: '放共用相簿的連結' })).toBeVisible()
})

test('行事曆：iPhone 用訂閱，其他手機用 Google 或下載；網址真的讀得到', async ({ phone, browser }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a, { whole: true, name: '測試行' })
  const open = async (p: Page) => {
    await tile(p).getByRole('button', { name: '加到手機行事曆' }).click()
    return p.getByRole('dialog', { name: '加到手機行事曆' })
  }
  const box = await open(a)
  const save = await box.getByRole('link', { name: '下載行事曆檔' }).getAttribute('href')
  const google = new URL((await box.getByRole('link', { name: '加到 Google 行事曆' }).getAttribute('href'))!)
  expect(google.searchParams.get('cid')).toBe(`webcal://localhost:3100${save!.replace('?save', '')}`)
  await expectNoSideScroll(a)
  const file = await a.request.get(save!)
  expect(file.headers()['content-type']).toContain('text/calendar')
  expect(await file.text()).toContain('X-WR-CALNAME:測試行')
  expect((await a.request.get(`/api/calendar/${'0'.repeat(32)}`)).status()).toBe(404)

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', storageState: await a.context().storageState() })
  const i = await context.newPage()
  await i.goto(a.url())
  await expect((await open(i)).getByRole('link', { name: '加到 iPhone 行事曆' })).toHaveAttribute('href', `webcal://localhost:3100${save!.replace('?save', '')}`)
  await context.close()
})
