import { addStops, card, expect, expectNoSideScroll, joinAs, makeTrip, openCard, openDay, order, setLeg, test, toDays } from './helpers'

test('新增三站、填路段時間，抵達時間正確推算', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '台南車站', '安平古堡', '花園夜市')
  await openDay(a)
  await a.getByLabel('出發時間').fill('09:30')
  await setLeg(a, '安平古堡', 20)
  await expect(card(a, '安平古堡').getByTestId('arrive')).toHaveText('10:50') // 9:30 + 停留 60 + 20
  await expect(card(a, '花園夜市').getByTestId('arrive')).toHaveText('—')
  await openCard(a, '台南車站')
  await card(a, '台南車站').getByLabel('停留').selectOption({ label: '30 分' })
  await expect(card(a, '安平古堡').getByTestId('arrive')).toHaveText('10:20')
  await a.reload()
  await toDays(a)
  await expect(card(a, '安平古堡').getByTestId('arrive')).toHaveText('10:20')
  expect(await order(a)).toEqual(['台南車站', '安平古堡', '花園夜市'])
})

test('拖曳把第三站移到第一', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '一', '二', '三')
  const grip = card(a, '三').getByRole('button', { name: /移動/ })
  await grip.scrollIntoViewIfNeeded()
  const target = (await card(a, '一').boundingBox())!
  const from = (await grip.boundingBox())!
  await a.mouse.move(from.x + 20, from.y + 20)
  await a.mouse.down()
  await a.mouse.move(from.x + 20, from.y - 40, { steps: 5 })
  await a.mouse.move(from.x + 20, target.y + 5, { steps: 10 })
  await a.mouse.up()
  await expect.poll(() => order(a)).toEqual(['三', '一', '二'])
  await a.waitForTimeout(500)
  await a.reload()
  await toDays(a)
  await expect.poll(() => order(a)).toEqual(['三', '一', '二'])
})

test('拖到螢幕下緣會自動捲動，按 Esc 取消', async ({ phone }) => {
  const a = await phone({ height: 500 })
  await makeTrip(a)
  await addStops(a, '一', '二', '三', '四', '五', '六')
  const grip = card(a, '一').getByRole('button', { name: /移動/ })
  await grip.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 200))
  const from = (await grip.boundingBox())!
  const drag = async () => {
    await a.mouse.move(from.x + 20, from.y + 20)
    await a.mouse.down()
    await a.mouse.move(from.x + 20, 495, { steps: 5 })
  }
  await drag()
  await a.keyboard.press('Escape')
  await a.mouse.up()
  expect(await order(a)).toEqual(['一', '二', '三', '四', '五', '六'])
  await grip.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 200))
  await drag()
  await a.waitForTimeout(1500)
  await a.mouse.up()
  await expect.poll(() => order(a)).toEqual(['二', '三', '四', '五', '六', '一'])
})

test('用鍵盤上移、移到第 2 天', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '一', '二', '三')
  const grip = card(a, '三').getByRole('button', { name: /移動/ })
  await grip.focus()
  await a.keyboard.press('ArrowUp')
  await expect.poll(() => order(a)).toEqual(['一', '三', '二'])
  await expect(grip).toBeFocused()
  await a.keyboard.press('ArrowUp')
  await a.keyboard.press('ArrowUp') // 已經在最前面，沒有作用
  await expect.poll(() => order(a)).toEqual(['三', '一', '二'])
  await expect(grip).toBeFocused()
  await openCard(a, '一')
  await card(a, '一').getByLabel('移到別天').selectOption({ label: '第 2 天 2 月 11 日（四）' })
  await expect.poll(() => order(a)).toEqual(['三', '二'])
  await a.getByRole('button', { name: /第 2 天/ }).click()
  await expect.poll(() => order(a)).toEqual(['一'])
})

test('固定 18:00 趕不上時顯示「會晚到 25 分」', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '海邊', '晚餐')
  await openDay(a)
  await a.getByLabel('出發時間').fill('17:05')
  await setLeg(a, '晚餐', 20)
  await openCard(a, '晚餐')
  await card(a, '晚餐').getByLabel('固定時間').fill('18:00')
  await expect(card(a, '晚餐').getByText('會晚到 25 分')).toBeVisible()
  await card(a, '晚餐').getByRole('button', { name: '取消固定時間' }).click()
  await expect(card(a, '晚餐').getByText('會晚到 25 分')).toBeHidden()
})

test('Google 地圖按鈕的網址正確並另開分頁', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  await addStops(a, '台南車站', 'A&B 咖啡')
  await openCard(a, 'A&B 咖啡')
  const open = card(a, 'A&B 咖啡').getByRole('link', { name: '用 Google 地圖打開' })
  await expect(open).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=A%26B%20%E5%92%96%E5%95%A1')
  const legLink = card(a, 'A&B 咖啡').getByRole('link', { name: /導航/ })
  await expect(legLink).toHaveAttribute('href', /maps\/dir\/\?api=1&origin=.*&destination=A%26B.*&travelmode=driving$/)
  await card(a, 'A&B 咖啡').getByLabel('交通方式').selectOption({ label: '大眾運輸' })
  await expect(legLink).toHaveAttribute('href', /travelmode=transit$/)
  const day = a.getByRole('link', { name: /整天路線/ })
  for (const link of [open, legLink, day]) {
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
  }
})

test('備註打到一半時收到家人的修改，打的字不會不見', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await addStops(a, '安平古堡')
  await joinAs(b, family, '乙')
  await openCard(a, '安平古堡')
  await openCard(b, '安平古堡')
  const note = card(a, '安平古堡').getByLabel('備註')
  await note.click()
  await a.keyboard.type('帶傘')
  await card(b, '安平古堡').getByLabel('名稱').fill('安平樹屋')
  for (let i = 0; i < 15; i++) {
    await a.keyboard.type('、水')
    await a.waitForTimeout(150)
  }
  await expect(a.getByTestId('stop-name')).toHaveText('安平樹屋')
  const all = '帶傘' + '、水'.repeat(15)
  await expect(card(a, '安平樹屋').getByLabel('備註')).toHaveValue(all)
  await expect(card(a, '安平樹屋').getByLabel('備註')).toBeFocused()
  await expect(card(b, '安平樹屋').getByLabel('備註')).toHaveValue(all)
})

for (const width of [360, 390, 1280])
  test(`寬度 ${width} 沒有橫向捲動`, async ({ phone }) => {
    const a = await phone({ width })
    const long = '名稱很長的地點'.repeat(5) + 'WWWWW'
    await makeTrip(a, { name: 'W'.repeat(40) })
    await addStops(a, long, '安平古堡')
    await openDay(a)
    await a.getByLabel('出發時間').fill('23:30')
    await setLeg(a, '安平古堡', 999)
    await openCard(a, long)
    await openCard(a, '安平古堡')
    await expect(card(a, '安平古堡').getByLabel('備註')).toBeVisible()
    await expectNoSideScroll(a)
  })
