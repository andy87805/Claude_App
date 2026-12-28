import { card, expect, expectNoSideScroll, inviteLink, makeTrip, test, visit } from './helpers'
import { PNG } from './png'

const FLIGHT = { kind: 'flight', no: 'CI 108', from: '桃園', to: '成田', date: '2027-02-10', start: 530, end: 780, code: 'ABC123', note: '第一航廈' }
const STAY = { kind: 'stay', name: '上野東誠飯店', alt: '上野ホテル', date: '2027-02-10', nights: 2, start: 900, end: 660, meals: 'breakfast', paid: true, site: 'Booking.com', note: '訂單 123' }

test('貼文字和照片，讀出航班和住宿，看過才加入行程', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a, { end: '2027-02-13' })
  const sent: { text: string; images: string[] }[] = []
  await a.route('**/api/read', (r) => (sent.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, items: [FLIGHT, STAY, { ...FLIGHT, no: 'CI 109', date: '2028-05-01' }] } })))
  await a.getByRole('button', { name: '新增行程' }).click()
  await expect(a.getByRole('button', { name: '貼上或拍照，自動填' })).toContainText('僅限航班和住宿')
  await expectNoSideScroll(a)
  await a.getByRole('button', { name: '貼上或拍照，自動填' }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await expect(sheet.getByRole('button', { name: '讀出航班和住宿' })).toBeDisabled()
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
  await sheet.getByRole('button', { name: '讀出航班和住宿' }).click()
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
  await sheet.getByRole('button', { name: '讀出航班和住宿' }).click()
  await expect(sheet.getByRole('heading', { name: '1 筆新的，點開看過再加入' })).toBeVisible()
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
  await sheet.getByRole('button', { name: '讀出航班和住宿' }).click()
  await expect(sheet.getByRole('status')).toContainText('今天的免費次數用完了')
  json = { ok: true, items: [] }
  await sheet.getByRole('button', { name: '讀出航班和住宿' }).click()
  await expect(sheet.getByRole('status')).toContainText('沒有讀到航班或住宿')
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
  await a.getByRole('button', { name: /自動填航班和住宿/ }).click()
  const sheet = a.getByRole('dialog', { name: '自動填' })
  await sheet.getByLabel('貼上文字').fill('CI108')
  await sheet.getByRole('button', { name: '讀出航班和住宿' }).click()
  await sheet.getByRole('button', { name: /CI 108/ }).click()
  await a.getByRole('dialog', { name: '新增行程' }).getByRole('button', { name: '加入行程' }).click()
  await sheet.getByRole('button', { name: /上野東誠飯店/ }).click()
  await a.getByRole('dialog', { name: '新增住宿' }).getByRole('button', { name: '下一步：選位置' }).click()
  await a.getByRole('button', { name: '只加名稱' }).click()
  await expect(sheet.getByRole('heading', { name: '都加好了' })).toBeVisible()
  await sheet.getByRole('button', { name: '關閉' }).click()
  const days = a.getByRole('region', { name: '每一天' })
  await expect(days).toContainText('上野東誠飯店2/11 到 2/13，2 晚')
  await expect(days).toContainText('CI 108 桃園到成田')

  await visit(g, await inviteLink(a), '小客')
  await g.getByRole('button', { name: '旅程', exact: true }).click()
  await expect(g.getByRole('button', { name: /打包行李/ })).toBeVisible()
  await expect(g.getByRole('button', { name: /自動填/ })).toHaveCount(0)
})
