import { readFileSync } from 'node:fs'
import { addStops, expect, expectNoSideScroll, makeTrip, taiwan, test } from './helpers'

test('最後一天可以把整趟做成一張圖存起來；花費自己選要不要寫', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a, { name: 'Tainan', start: taiwan(-2), end: taiwan(0) })
  await addStops(a, '安平古堡', '赤崁樓')
  await a.getByRole('button', { name: '旅程', exact: true }).click()
  const tile = a.getByRole('region', { name: '旅行回顧' })
  await expect(tile).toContainText('3 天、2 個地方')
  await a.getByRole('button', { name: '記一筆' }).click()
  await a.getByLabel('金額').fill('300')
  await a.getByLabel('買了什麼').fill('晚餐')
  await a.getByRole('button', { name: '存起來' }).click()
  await tile.getByRole('button', { name: '做成一張圖' }).click()
  const sheet = a.getByRole('dialog', { name: '旅行回顧' })
  await expect(sheet.getByRole('img', { name: 'Tainan：3 天、2 個地方', exact: true })).toBeVisible()
  await sheet.getByRole('switch').check()
  await expect(sheet.getByRole('img', { name: 'Tainan：3 天、2 個地方，大家一共花了 300 元' })).toBeVisible()
  await expectNoSideScroll(a)
  const [file] = await Promise.all([a.waitForEvent('download'), sheet.getByRole('button', { name: '存成圖片' }).click()])
  // 測試的瀏覽器沒有中文語系，中文檔名會變成 download，所以這裡用英文
  expect(file.suggestedFilename()).toBe('Tainan.png')
  const png = readFileSync(await file.path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350])
})

test('還沒到最後一天，不顯示旅行回顧', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { start: taiwan(-1), end: taiwan(1) })
  await a.getByRole('button', { name: '旅程', exact: true }).click()
  await expect(a.getByRole('region', { name: '記帳分帳' })).toBeVisible()
  await expect(a.getByRole('region', { name: '旅行回顧' })).toHaveCount(0)
})
