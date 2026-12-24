import { expect, expectNoSideScroll, inviteLink, makeTrip, test, visit } from './helpers'
import { PNG } from './png'

test('朋友點連結 → 自己取名字、放大頭貼 → 只看到這一趟，家人馬上看到他', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { tripUrl } = await makeTrip(a)
  const invite = await inviteLink(a)
  expect(invite).toMatch(/\/join#[0-9a-f]{32}$/)
  await b.goto(invite)
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
  await b.getByLabel('你的大頭貼').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await expect(b.locator('.pick img')).toBeVisible()
  await b.getByLabel('你的名字').fill('朋友')
  await b.getByRole('button', { name: '進入行程' }).click()
  await b.waitForURL(tripUrl)
  for (const p of [a, b]) {
    const crew = p.getByRole('list', { name: '成員' }).getByRole('listitem')
    await expect(crew).toHaveCount(4)
    await expect(crew.filter({ hasText: '朋友' }).locator('img')).toBeVisible()
  }
  await b.goto('/')
  await expect(b.getByRole('link', { name: /測試旅程/ })).toBeVisible()
  await expect(b.getByRole('link', { name: '建立新旅程' })).toHaveCount(0)
  await b.goto('/new')
  await expect(b.getByLabel('家庭密碼', { exact: true })).toBeVisible()
  await expect(b.getByLabel('旅程名稱')).toHaveCount(0)
})

test('朋友可以改自己的名字，看不到管理按鈕；換手機再點連結，選自己就回來', async ({ phone }) => {
  const [a, b, c] = [await phone(), await phone(), await phone()]
  await makeTrip(a)
  const invite = await inviteLink(a)
  await visit(b, invite, '朋友')
  await b.getByRole('button', { name: '旅程設定' }).click()
  const box = b.getByRole('region', { name: '旅程設定' })
  await box.getByLabel('朋友的名字').fill('好朋友')
  await expect(a.getByRole('list', { name: '成員' }).getByText('好朋友')).toBeVisible()
  for (const name of [/移除/, /邀請連結|換新連結/, '刪除旅程']) await expect(box.getByRole('button', { name })).toHaveCount(0)
  await expect(box.getByRole('checkbox')).toHaveCount(0)
  await c.goto(invite)
  await expect(c.getByRole('radio', { name: '甲' })).toHaveCount(0) // 不能選家人
  await c.getByRole('radio', { name: '好朋友' }).click()
  await c.getByRole('button', { name: '進入行程' }).click()
  await c.waitForURL(/\/trip\?id=/)
  await expect(c.getByRole('list', { name: '成員' }).getByRole('listitem')).toHaveCount(4)
})

test('已經看得到的人再點連結，直接進到行程', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { tripUrl } = await makeTrip(a)
  const invite = await inviteLink(a)
  await visit(b, invite, '朋友')
  for (const p of [a, b]) {
    await p.goto('about:blank')
    await p.goto(invite)
    await p.waitForURL(tripUrl)
  }
})

test('移除朋友：他馬上看不到，舊連結也失效', async ({ phone }) => {
  const [a, b, c] = [await phone(), await phone(), await phone()]
  await makeTrip(a)
  const invite = await inviteLink(a)
  await visit(b, invite, '朋友')
  await a.getByRole('button', { name: '移除朋友' }).click()
  await a.getByRole('dialog').getByRole('button', { name: '移除' }).click()
  await expect(b.getByRole('heading', { name: '現在看不到這趟旅程' })).toBeVisible()
  await expect(a.getByRole('button', { name: '移除朋友' })).toHaveCount(0)
  await expect(a.getByLabel('邀請連結')).not.toHaveValue(invite)
  await c.goto(invite)
  await expect(c.getByText('這條連結已經換新了，請家人再傳一次')).toBeVisible()
  await visit(c, await a.getByLabel('邀請連結').inputValue(), '另一位')
  await expect(c.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
  await b.goto('/')
  await expect(b.getByRole('link', { name: /測試旅程/ })).toHaveCount(0)
})

test('換新連結後，另一位家人的手機也看到新的', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a)
  const invite = await inviteLink(a)
  await a.getByRole('button', { name: '換新連結' }).click()
  await a.getByRole('dialog').getByRole('button', { name: '換新連結' }).click()
  await expect(a.getByLabel('邀請連結')).not.toHaveValue(invite)
  const fresh = await a.getByLabel('邀請連結').inputValue()
  await a.reload()
  await a.getByRole('button', { name: '旅程設定' }).click()
  await expect(a.getByLabel('邀請連結')).toHaveValue(fresh)
})

test('全新的手機在首頁貼上整段訊息，就能加入', async ({ phone }) => {
  const [a, b] = [await phone(), await phone({ width: 360 })]
  await makeTrip(a)
  const invite = await inviteLink(a)
  await b.goto('/')
  const box = b.getByLabel('朋友：貼上家人給的連結')
  await box.fill('你好')
  await b.getByRole('button', { name: '加入旅程' }).click()
  await expect(b.getByRole('alert').filter({ hasText: '這不是邀請連結' })).toBeVisible()
  await expectNoSideScroll(b)
  await box.fill(`一起排「測試旅程」的行程 ${invite}`)
  await b.getByRole('button', { name: '加入旅程' }).click()
  await b.getByLabel('你的名字').fill('朋友')
  await b.getByRole('button', { name: '進入行程' }).click()
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
})

test('名字是 <img src=x onerror=alert(1)> 時照字面顯示', async ({ phone }) => {
  const [a, b, c] = [await phone(), await phone(), await phone()]
  const evil = '<img src=x onerror=alert(1)>'
  await makeTrip(a, { name: evil, me: evil })
  const invite = await inviteLink(a)
  await visit(b, invite, evil)
  await expect(a.getByRole('list', { name: '成員' }).getByText(evil)).toHaveCount(2)
  await c.goto(invite)
  await expect(c.getByRole('radio', { name: evil })).toBeVisible()
  await expect(c.getByRole('heading', { name: evil })).toBeVisible()
})

for (const width of [360, 390, 1280])
  test(`加入頁和設定在寬度 ${width} 沒有橫向捲動`, async ({ phone }) => {
    const [a, b, c] = [await phone({ width }), await phone({ width }), await phone({ width })]
    const long = '很長的名字'.repeat(8)
    await makeTrip(a, { name: long, me: long, others: [long, 'W'.repeat(40)] })
    const invite = await inviteLink(a)
    await visit(b, invite, 'W'.repeat(40))
    await expect(a.getByRole('button', { name: /^移除W/ })).toBeVisible()
    await expectNoSideScroll(a)
    await b.getByRole('button', { name: '旅程設定' }).click()
    await expectNoSideScroll(b)
    await c.goto(invite)
    await c.getByText('我是家人').click()
    await expectNoSideScroll(c)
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
