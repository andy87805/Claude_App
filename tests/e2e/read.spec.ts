import { card, expect, expectNoSideScroll, inviteLink, joinAs, makeTrip, order, test, visit } from './helpers'
import { PNG } from './png'

const FLIGHT = { kind: 'flight', no: 'CI 108', from: '桃園', to: '成田', date: '2027-02-10', start: 530, end: 780, code: 'ABC123', note: '第一航廈' }
const STAY = { kind: 'stay', name: '上野東誠飯店', alt: '上野ホテル', date: '2027-02-10', nights: 2, start: 900, end: 660, meals: 'breakfast', paid: true, site: 'Booking.com', note: '訂單 123' }

test('貼文字和照片，讀出航班和住宿，看過才加入行程', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a, { end: '2027-02-13' })
  const sent: { text: string; images: string[] }[] = []
  await a.route('**/api/read', (r) => (sent.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, items: [FLIGHT, STAY, { ...FLIGHT, no: 'CI 109', date: '2028-05-01' }] } })))
  await a.getByRole('button', { name: '新增行程' }).click()
  await expect(a.getByRole('button', { name: '貼上或拍照，自動填' })).toContainText('航班、住宿、行程都可以')
  await expectNoSideScroll(a)
  await a.getByRole('button', { name: '貼上或拍照，自動填' }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await expect(sheet.getByRole('button', { name: /開始讀取|重新讀取/ })).toBeDisabled()
  await sheet.getByLabel('貼上文字').fill('CI108 桃園成田')
  await sheet.getByLabel('加照片或截圖').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }])
  await expect(sheet.getByRole('button', { name: /拿掉第/ })).toHaveCount(2)
  // 點照片是放大，不會被拿掉；再點一下放更大
  await expectNoSideScroll(a)
  await sheet.getByRole('button', { name: '放大第 1 張' }).click()
  const zoom = a.getByRole('dialog', { name: '第 1 張照片' })
  const width = () => zoom.getByRole('img').evaluate((e) => e.getBoundingClientRect().width)
  const fit = await width()
  expect(fit).toBeGreaterThan(280)
  await zoom.getByRole('button', { name: '放大', exact: true }).click()
  await expect.poll(width).toBeGreaterThan(fit * 2)
  await expectNoSideScroll(a)
  await zoom.getByRole('button', { name: '縮小', exact: true }).click()
  await expect.poll(width).toBe(fit)
  await zoom.getByRole('button', { name: '關閉' }).click()
  await expect(sheet.getByRole('button', { name: /拿掉第/ })).toHaveCount(2)
  await sheet.getByRole('button', { name: '放大第 2 張' }).click()
  await a.getByRole('dialog', { name: '第 2 張照片' }).getByRole('button', { name: '拿掉這張' }).click()
  await expect(sheet.getByRole('button', { name: /拿掉第/ })).toHaveCount(1)
  await sheet.getByLabel('加照片或截圖').setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: PNG })
  await sheet.getByRole('button', { name: '拿掉第 2 張' }).click()
  await expectNoSideScroll(a)
  await sheet.getByRole('button', { name: /開始讀取|重新讀取/ }).click()
  await expect(sheet.getByRole('listitem')).toHaveCount(3)
  expect(sent[0]!.text).toBe('CI108 桃園成田')
  expect(sent[0]!.images).toHaveLength(1)
  expect(sent[0]!.images[0]).toMatch(/^data:image\/jpeg;base64,/)
  await expectNoSideScroll(a)

  // 航班：表單填好了，改一格再加
  await sheet.getByRole('button', { name: /CI 108/ }).click()
  const flight = a.getByRole('dialog', { name: '新增行程' })
  await expect(flight.getByLabel('航班編號')).toHaveValue('CI 108')
  await expect(flight.getByLabel('從')).toHaveValue('桃園')
  await expect(flight.getByLabel('起飛')).toHaveValue('08:50')
  await expect(flight.getByLabel('抵達')).toHaveValue('13:00')
  await expect(flight.getByLabel('訂位代號')).toHaveValue('ABC123')
  await expect(flight.getByLabel('細節')).toHaveValue('第一航廈')
  await flight.getByLabel('到', { exact: true }).fill('羽田')
  await flight.getByRole('button', { name: '加入行程' }).click()
  await expect(sheet.getByRole('listitem').first()).toContainText('加好了')

  // 住宿
  await sheet.getByRole('button', { name: /上野東誠飯店/ }).click()
  const stay = a.getByRole('dialog', { name: '新增住宿' })
  await expect(stay.getByLabel('住幾晚')).toHaveValue('2')
  await expect(stay.getByLabel('入住時間')).toHaveValue('15:00')
  await expect(stay.getByLabel('付款')).toHaveValue('true')
  await expect(stay.getByLabel('在哪裡訂的')).toHaveValue('Booking.com')
  await stay.getByRole('button', { name: '下一步：選位置' }).click()
  await a.getByRole('button', { name: '只加名稱' }).click()
  await expect(sheet.getByRole('listitem').nth(1)).toContainText('加好了')

  // 日期不在旅程裡，要自己選；不加也可以
  await sheet.getByRole('button', { name: /CI 109/ }).click()
  await expect(flight).toContainText('資料上寫的是 2028/5/1，不在這趟旅程裡')
  await flight.getByRole('button', { name: '關閉' }).click()

  // 同一份再讀一次：已經有的不能再加，只剩新的
  await sheet.getByRole('button', { name: /開始讀取|重新讀取/ }).click()
  await expect(sheet.getByRole('heading', { name: '1 筆航班和住宿，點開看過再加入' })).toBeVisible()
  await expect(sheet.getByRole('listitem').filter({ hasText: '已經有了' })).toHaveCount(2)
  await expect(sheet.getByRole('button', { name: /上野東誠飯店/ })).toBeDisabled()
  await expect(sheet.getByRole('button', { name: /CI 109/ })).toBeEnabled()
  await sheet.getByRole('button', { name: '關閉' }).click()
  await expect(card(a, 'CI 108 桃園到羽田')).toBeVisible()
  await expect(card(a, '上野東誠飯店')).toContainText('第 1 晚，共 2 晚')
  await expect(card(a, 'CI 109 桃園到成田')).toHaveCount(0)
})

test('讀不到、額度用完都說清楚，貼的內容還在；客人沒有這個按鈕', async ({ phone }) => {
  const [a, g] = [await phone(), await phone()]
  await makeTrip(a)
  let json: object = { ok: false, why: 'quota' }
  await a.route('**/api/read', (r) => r.fulfill({ json }))
  await a.getByRole('button', { name: '新增住宿' }).click()
  await a.getByRole('button', { name: '貼上或拍照，自動填' }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await sheet.getByLabel('貼上文字').fill('你好')
  await sheet.getByRole('button', { name: /開始讀取|重新讀取/ }).click()
  await expect(sheet.getByRole('status')).toContainText('今天的免費次數用完了')
  json = { ok: true, items: [] }
  await sheet.getByRole('button', { name: /開始讀取|重新讀取/ }).click()
  await expect(sheet.getByRole('status')).toContainText('沒有讀到航班、住宿或行程')
  await expect(sheet.getByLabel('貼上文字')).toHaveValue('你好')
  await sheet.getByLabel('加照片或截圖').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('壞掉') })
  await expect(sheet.getByRole('status')).toContainText('打不開')
  await sheet.getByRole('button', { name: '關閉' }).click()

  await visit(g, await inviteLink(a), '小客')
  await g.getByRole('button', { name: '新增行程' }).click()
  await expect(g.getByRole('dialog', { name: '新增行程' })).toBeVisible()
  await expect(g.getByRole('button', { name: '貼上或拍照，自動填' })).toHaveCount(0)
})

test('旅程總覽也能自動填：連續加好幾天，留在總覽就看得到', async ({ phone }) => {
  const [a, g] = [await phone({ width: 320 }), await phone()]
  await makeTrip(a, { end: '2027-02-13', whole: true })
  await a.route('**/api/read', (r) => r.fulfill({ json: { ok: true, items: [{ ...FLIGHT, date: '2027-02-13' }, { ...STAY, date: '2027-02-11' }] } }))
  await expectNoSideScroll(a)
  await a.getByRole('button', { name: /自動填行程/ }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await sheet.getByLabel('貼上文字').fill('CI108')
  await sheet.getByRole('button', { name: /開始讀取|重新讀取/ }).click()
  await sheet.getByRole('button', { name: /CI 108/ }).click()
  await a.getByRole('dialog', { name: '新增行程' }).getByRole('button', { name: '加入行程' }).click()
  await sheet.getByRole('button', { name: /上野東誠飯店/ }).click()
  await a.getByRole('dialog', { name: '新增住宿' }).getByRole('button', { name: '下一步：選位置' }).click()
  await a.getByRole('button', { name: '只加名稱' }).click()
  await expect(sheet.getByRole('heading', { name: '航班和住宿都加好了' })).toBeVisible()
  await sheet.getByRole('button', { name: '關閉' }).click()
  const days = a.getByRole('region', { name: '每一天' })
  await expect(days).toContainText('上野東誠飯店2/11 到 2/13，2 晚')
  await expect(days).toContainText('CI 108 桃園到成田')

  await visit(g, await inviteLink(a), '小客')
  await g.getByRole('button', { name: '旅程', exact: true }).click()
  await expect(g.getByRole('button', { name: /打包行李/ })).toBeVisible()
  await expect(g.getByRole('button', { name: /自動填/ })).toHaveCount(0)
})

test('讀到一整份行程：照天勾好一次加入，沒寫哪一天的放進想去清單', async ({ phone }) => {
  const [a, b] = [await phone({ width: 320 }), await phone()]
  await joinAs(b, (await makeTrip(a)).family, '乙')
  const plan = (name: string, more: object = {}) => ({ kind: 'place', name, date: '2027-02-10', part: '', start: null, end: null, note: '', ...more })
  await a.route('**/api/read', (r) => r.fulfill({ json: { ok: true, items: [
    plan('淺草寺', { part: '早上', note: '求籤' }), plan('壽司大', { start: 720 }), plan('晴空塔'), plan('不想去的店'),
    plan('新幹線 東京到京都', { kind: 'ride', date: '2027-02-11', start: 543, end: 675 }),
    plan('阿美橫町', { date: null }), plan('隅田川遊船票', { kind: 'ticket', date: null }), plan('金閣寺', { date: '2028-05-01' }),
  ] } }))
  await a.getByRole('button', { name: '新增行程' }).click()
  await a.getByRole('button', { name: '貼上或拍照，自動填' }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await sheet.getByLabel('貼上文字').fill('第一天早上淺草寺')
  await sheet.getByRole('button', { name: '開始讀取' }).click()
  const first = sheet.getByRole('group', { name: /^第 1 天/ })
  await expect(first.getByRole('listitem')).toHaveCount(4)
  await expect(first.getByRole('listitem').first()).toContainText('早上')
  await expect(sheet.getByRole('group', { name: /^第 2 天/ })).toContainText('09:03 到 11:15')
  await expectNoSideScroll(a)
  await first.getByRole('checkbox', { name: /不想去的店/ }).uncheck()
  // 票券不能放進想去清單，要先選哪一天
  await expect(sheet.getByRole('checkbox', { name: /隅田川遊船票/ })).toBeDisabled()
  await sheet.getByLabel('隅田川遊船票要放哪裡').selectOption({ index: 2 })
  await expect(sheet.getByRole('checkbox', { name: /隅田川遊船票/ })).toBeChecked()
  await expectNoSideScroll(a)
  await expect(sheet.getByRole('group', { name: '沒有對到日期' })).toContainText('不在這趟的日期裡')
  await sheet.getByRole('button', { name: '加入 7 個行程' }).click()
  await expect(sheet.getByText('加好了', { exact: true })).toHaveCount(7)
  await expect(sheet.getByRole('button', { name: '加入 0 個行程' })).toBeDisabled()

  // 再讀一次：已經有的不會勾
  await sheet.getByRole('button', { name: '重新讀取' }).click()
  await expect(sheet.getByText('已經有了')).toHaveCount(7)
  await expect(sheet.getByRole('button', { name: '加入 1 個行程' })).toBeVisible()
  await sheet.getByRole('button', { name: '關閉' }).click()

  // 家人那邊也看得到，順序照資料，沒寫時間的沒有時間
  for (const p of [a, b]) await expect.poll(() => order(p)).toEqual(['淺草寺', '壽司大', '晴空塔'])
  await expect(card(b, '淺草寺').getByTestId('arrive')).toHaveCount(0)
  await expect(card(b, '壽司大').getByTestId('arrive')).toHaveText('12:00')
  await b.getByRole('button', { name: '旅程', exact: true }).click()
  await expect(b.getByRole('region', { name: '想去清單' })).toContainText('阿美橫町')
  await expect(b.getByRole('region', { name: '想去清單' })).toContainText('金閣寺')
})

test('讀到的行程可以先改細項，確認好才加入', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a)
  const plan = (name: string, more: object = {}) => ({ kind: 'place', name, date: '2027-02-10', part: '', start: null, end: null, note: '', ...more })
  await a.route('**/api/read', (r) => r.fulfill({ json: { ok: true, items: [plan('淺草司', { part: '早上', note: '求籤' }), plan('巴士', { date: null }), plan('晴空塔')] } }))
  await a.getByRole('button', { name: '新增行程' }).click()
  await a.getByRole('button', { name: '貼上或拍照，自動填' }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await sheet.getByLabel('貼上文字').fill('淺草')
  await sheet.getByRole('button', { name: '開始讀取' }).click()

  // 改名稱、日期、時間、備註；還沒按加入，行程不會動
  await sheet.getByRole('button', { name: '修改淺草司' }).click()
  const form = a.getByRole('dialog', { name: '修改讀到的行程' })
  await expect(form.getByLabel('名稱')).toHaveValue('淺草司')
  await expect(form.getByLabel('大概什麼時候')).toHaveValue('早上')
  await expect(form.getByLabel('備註（選填）')).toHaveValue('求籤')
  await form.getByLabel('名稱').fill('淺草寺')
  await form.getByLabel('日期').selectOption({ index: 2 })
  await form.getByLabel('時間（選填）').fill('10:30')
  await form.getByLabel('備註（選填）').fill('求籤、買人形燒')
  await expectNoSideScroll(a)
  await form.getByRole('button', { name: '改好了' }).click()
  const second = sheet.getByRole('group', { name: /^第 2 天/ })
  await expect(second.getByRole('listitem')).toContainText('淺草寺10:30求籤、買人形燒')
  await expect(sheet.getByRole('button', { name: '加入 3 個行程' })).toBeVisible()
  await expectNoSideScroll(a)

  // 沒有日期的改成交通：要選日期，可以填出發和抵達
  await sheet.getByRole('button', { name: '修改巴士' }).click()
  await form.getByText('交通', { exact: true }).click()
  await expect(form.getByRole('button', { name: '改好了' })).toBeDisabled()
  await form.getByLabel('日期').selectOption({ index: 1 })
  await form.getByLabel('出發').fill('09:00')
  await form.getByLabel('抵達').fill('10:20')
  await form.getByRole('button', { name: '改好了' }).click()
  // 打開看看又關掉，什麼都沒變
  await sheet.getByRole('button', { name: '修改晴空塔' }).click()
  await form.getByLabel('名稱').fill('不要存')
  await form.getByRole('button', { name: '關閉' }).click()
  await expect(sheet.getByText('晴空塔', { exact: true })).toBeVisible()

  await sheet.getByRole('button', { name: '加入 3 個行程' }).click()
  await expect(sheet.getByRole('button', { name: /^修改/ })).toHaveCount(0)
  await sheet.getByRole('button', { name: '關閉' }).click()
  await a.getByRole('button', { name: /^第 1 天/ }).click()
  await expect.poll(() => order(a)).toEqual(['巴士', '晴空塔'])
  await expect(card(a, '巴士')).toContainText('10:20 抵達')
  await a.getByRole('button', { name: /^第 2 天/ }).click()
  await expect(card(a, '淺草寺').getByTestId('arrive')).toHaveText('10:30')
  await expect(card(a, '淺草寺')).toContainText('求籤、買人形燒')
})
