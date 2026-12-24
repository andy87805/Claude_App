import { expect, expectNoSideScroll, joinAs, makeTrip, test } from './helpers'

test('建立旅程 → 家人點連結 → 選我是乙 → 看到行程', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { invite, recovery, tripUrl } = await makeTrip(a)
  expect(invite).toMatch(/\/join#[0-9a-f]{32}$/)
  expect(recovery).toMatch(/^([0-9A-F]{4}-){3}[0-9A-F]{4}$/)
  // 家人端：點連結之後只要按兩下
  await b.goto(invite)
  await b.getByRole('radio', { name: '乙' }).click()
  await b.getByRole('button', { name: '進入行程' }).click()
  await b.waitForURL(tripUrl)
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
  await b.goto('/')
  await expect(b.getByRole('link', { name: /測試旅程/ })).toBeVisible()
})

test('已加入的人再點連結，直接進到行程', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { invite, tripUrl } = await makeTrip(a)
  await joinAs(b, invite, '乙')
  await b.goto('about:blank')
  await b.goto(invite)
  await b.waitForURL(tripUrl)
  await a.goto('about:blank')
  await a.goto(invite)
  await a.waitForURL(tripUrl)
})

test('不在名單上的人輸入名字加入', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { invite } = await makeTrip(a)
  await b.goto(invite)
  await b.getByRole('radio', { name: '名單上沒有我' }).click()
  await b.getByLabel('你的名字').fill('丁')
  await b.getByRole('button', { name: '進入行程' }).click()
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
})

test('舊連結顯示「這條連結已經換新了，請家人再傳一次」', async ({ phone }) => {
  const a = await phone()
  await a.goto('/join#00000000000000000000000000000000')
  await expect(a.getByText('這條連結已經換新了，請家人再傳一次')).toBeVisible()
})

test('選建立者的名字會要求救援碼，輸入正確後進入', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { invite, recovery } = await makeTrip(a)
  await b.goto(invite)
  await b.getByRole('radio', { name: '甲' }).click()
  await b.getByLabel('救援碼').fill('0000-0000-0000-0000')
  await b.getByRole('button', { name: '進入行程' }).click()
  await expect(b.getByText('救援碼不對，請再檢查一次')).toBeVisible()
  await b.getByLabel('救援碼').fill(recovery.toLowerCase())
  await b.getByRole('button', { name: '進入行程' }).click()
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
})

test('名字是 <img src=x onerror=alert(1)> 時照字面顯示', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const evil = '<img src=x onerror=alert(1)>'
  const { invite } = await makeTrip(a, { name: evil, others: [evil] })
  await b.goto(invite)
  await expect(b.getByRole('radio', { name: evil })).toBeVisible()
  await expect(b.getByRole('heading', { name: evil })).toBeVisible()
})

test('一次選多張大頭貼，配上名字，家人在加入頁看得到', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const png = Buffer.from(
    await a.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 600
      c.height = 900
      const g = c.getContext('2d')!
      g.fillStyle = 'red'
      g.fillRect(100, 100, 400, 400)
      return c.toDataURL('image/png').split(',')[1]!
    }),
    'base64',
  )
  await a.goto('/new')
  await a.getByLabel('旅程名稱').fill('測試旅程')
  await a.getByLabel('開始日期').fill('2027-02-10')
  await a.getByLabel('結束日期').fill('2027-02-10')
  await a.getByLabel('你的名字').fill('甲')
  const file = (name: string) => ({ name, mimeType: 'image/png', buffer: png })
  await a.getByLabel('一次選多張大頭貼').setInputFiles([file('1.png'), file('2.png')])
  await a.getByLabel('第 1 位家人的名字').fill('乙')
  await a.getByLabel('第 2 位家人的名字').fill('丙')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await b.goto(await a.getByLabel('邀請連結').inputValue())
  const pictures = b.getByRole('radiogroup').locator('img')
  await expect(pictures).toHaveCount(2)
  const info = await pictures.first().evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 192
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    return { size: [img.naturalWidth, img.naturalHeight], corner: g.getImageData(2, 2, 1, 1).data[3] }
  })
  expect(info).toEqual({ size: [192, 192], corner: 0 }) // 透明背景有保留
})

test('結束日期早於開始日期時說明原因，不會送出', async ({ phone }) => {
  const a = await phone()
  await a.goto('/new')
  await a.getByLabel('旅程名稱').fill('測試旅程')
  await a.getByLabel('你的名字').fill('甲')
  await a.getByLabel('開始日期').fill('2027-02-10')
  await a.getByLabel('結束日期').fill('2027-02-09')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(a.getByText('結束日期不能早於開始日期')).toBeVisible()
  await a.getByLabel('結束日期').fill('2027-03-15')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(a.getByText('一趟旅程最多 30 天')).toBeVisible()
})

for (const width of [360, 390, 1280])
  test(`寬度 ${width} 沒有橫向捲動`, async ({ phone }) => {
    const [a, b] = [await phone({ width }), await phone({ width })]
    const long = '很長的名字'.repeat(8)
    await a.goto('/new')
    await a.getByRole('button', { name: '加一位家人' }).click()
    await expectNoSideScroll(a)
    const { invite } = await makeTrip(a, { name: long, others: [long, 'W'.repeat(40)] })
    await expectNoSideScroll(a)
    await a.goto('/')
    await expect(a.getByRole('link', { name: new RegExp(long) })).toBeVisible()
    await expectNoSideScroll(a)
    await b.goto(invite)
    await b.getByRole('radio', { name: '甲' }).click()
    await expect(b.getByLabel('救援碼')).toBeVisible()
    await expectNoSideScroll(b)
  })

test('全新的手機在首頁貼上家人傳的整段訊息，就能加入', async ({ phone }) => {
  const [a, b] = [await phone(), await phone({ width: 360 })]
  const { invite } = await makeTrip(a)
  await b.goto('/')
  const box = b.getByLabel('貼上家人傳的連結')
  await box.fill('你好')
  await b.getByRole('button', { name: '加入旅程' }).click()
  await expect(b.getByRole('alert').filter({ hasText: '這不是邀請連結' })).toBeVisible()
  await expectNoSideScroll(b)
  await box.fill(`一起排「測試旅程」的行程 ${invite}`)
  await b.getByRole('button', { name: '加入旅程' }).click()
  await b.getByRole('radio', { name: '乙' }).click()
  await b.getByRole('button', { name: '進入行程' }).click()
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
})

test('可以加到手機桌面：設定檔和圖示都打得開', async ({ phone }) => {
  const a = await phone()
  await a.goto('/')
  const href = await a.locator('link[rel=manifest]').getAttribute('href')
  const manifest = await (await a.request.get(href!)).json()
  expect(manifest).toMatchObject({ name: '家庭旅遊', display: 'standalone', start_url: '/' })
  const apple = await a.locator('link[rel=apple-touch-icon]').getAttribute('href')
  const icons = [...manifest.icons.map((i: { src: string }) => i.src), apple!]
  expect(icons).toHaveLength(4)
  for (const src of icons) {
    const r = await a.request.get(src)
    expect([src, r.status(), r.headers()['content-type']]).toEqual([src, 200, 'image/png'])
  }
  await a.getByText('放到手機桌面').click()
  await expect(a.getByText(/加入主畫面/)).toBeVisible()
})

test('排程用的網址會叫醒資料庫', async ({ request }) => {
  const res = await request.get('/api/awake')
  expect(res.status()).toBe(204)
  expect(res.headers()['cache-control']).toBe('no-store')
})
