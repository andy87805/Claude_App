import { addStops, expect, makeTrip, test, toDays } from './helpers'

test('更新前存在手機裡的行程，沒有打包和蓋章的欄位，離線打開也不會壞', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '安平古堡')
  await a.waitForTimeout(800)
  await a.reload()
  await toDays(a)
  await expect(a.locator('.hero').getByTestId('next')).toHaveText('安平古堡')
  await a.waitForFunction(() => navigator.serviceWorker.ready.then(() => true))
  await a.route(/\/rest\/v1\//, (r) => r.abort())
  await a.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('trip:'))!
    const saved = JSON.parse(localStorage.getItem(key)!)
    delete saved.snapshot.packs
    for (const s of saved.snapshot.stops) delete s.stamped
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await a.reload()
  await toDays(a)
  await expect(a.locator('.hero').getByTestId('next')).toHaveText('安平古堡')
  await expect(a.getByText('0 / 1')).toBeVisible()
  await a.getByRole('button', { name: '打包', exact: true }).click()
  await expect(a.locator('.luggage')).toContainText('0 / 0')
})
