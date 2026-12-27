import { quote, makeFamily, sql } from '../db/sql'
import { addStops, expect, expectNoSideScroll, joinAs, makeTrip, signIn, test, toDays, goPack } from './helpers'
import { PNG } from './png'

const crew = (p: import('@playwright/test').Page) => p.getByRole('list', { name: '成員' }).getByRole('listitem')
/** 把這個家庭所有手機上次打開的時間往前移 */
const lastSeen = (name: string, days: number) =>
  sql(`update public.family_sessions s set seen_at = now() - interval '${days} days' from public.people p where p.id = s.person_id and p.name = ${quote(name)}`)

test('第一次輸入密碼、點自己；之後打開直接看到所有旅程', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await b.goto('/')
  await signIn(b, family.password, '乙')
  await expect(b.getByRole('link', { name: /^乙/ })).toBeVisible()
  await expect(b.getByRole('link', { name: /測試旅程/ })).toBeVisible()
  await b.goto('about:blank')
  await b.goto('/')
  await expect(b.getByRole('link', { name: /測試旅程/ })).toBeVisible()
  await expect(b.getByLabel('家庭密碼', { exact: true })).toHaveCount(0)
  await expect(b.getByRole('heading', { name: '你是誰？' })).toHaveCount(0)
})

test('密碼錯會說明，錯 5 次請稍後再試；密碼可以顯示', async ({ phone }) => {
  const a = await phone()
  await a.goto('/')
  const box = a.getByLabel('家庭密碼', { exact: true })
  await expect(box).toHaveAttribute('autocomplete', 'current-password')
  await box.fill('nope-nope')
  await a.getByRole('button', { name: '顯示' }).click()
  await expect(box).toHaveAttribute('type', 'text')
  for (let i = 0; i < 5; i++) {
    const answer = a.waitForResponse(/enter_family/)
    await a.getByRole('button', { name: '進入', exact: true }).click()
    await answer
    await expect(a.getByText('密碼不對，請再試一次')).toBeVisible()
  }
  await a.getByRole('button', { name: '進入', exact: true }).click()
  await expect(a.getByText('輸錯太多次了，請過 15 分鐘再試')).toBeVisible()
})

test('29 天沒打開還是直接進去；31 天要再輸入密碼，但不用重選自己', async ({ phone }) => {
  const a = await phone()
  const me = `甲${Date.now()}`
  const { family, tripUrl } = await makeTrip(a, { me })
  lastSeen(me, 29)
  await a.goto('/')
  await expect(a.getByRole('link', { name: /測試旅程/ })).toBeVisible()
  lastSeen(me, 31)
  await a.goto('/')
  await expect(a.getByLabel('家庭密碼', { exact: true })).toBeVisible()
  await expect(a.getByRole('link', { name: /測試旅程/ })).toHaveCount(0)
  expect(await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('trip:')))).toEqual([])
  await a.goto(tripUrl)
  await a.getByLabel('家庭密碼', { exact: true }).fill(family.password)
  await a.getByRole('button', { name: '進入', exact: true }).click()
  await expect(a.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
})

test('換名字和大頭貼，別的手機開著的旅程馬上跟著變；選錯可以換人', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await joinAs(b, family, '丙')
  await b.goto('/family')
  await b.getByRole('list', { name: '家人' }).getByRole('button', { name: '乙' }).click()
  await expect(b.getByLabel('名字', { exact: true })).toHaveValue('乙')
  await b.getByLabel('名字', { exact: true }).fill('小乙')
  await b.getByRole('button', { name: '儲存' }).click()
  await expect(b.getByText('存好了')).toBeVisible()
  await b.getByLabel('我的大頭貼').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await expect(crew(a).filter({ hasText: '小乙' }).locator('img')).toBeVisible()
  await b.goto('/')
  await expect(b.getByRole('link', { name: /^小乙/ }).locator('img')).toBeVisible()
})

test('建立時沒勾選的人不在成員裡，但看得到也能改；設定裡可以再加回來', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const password = makeFamily(['甲', '乙', '丙'])
  await a.goto('/new')
  await signIn(a, password, '甲')
  // 預設都不勾，「全選」按一次全勾、再按一次全部取消
  const ticked = a.getByRole('checkbox', { checked: true })
  await expect(a.getByRole('checkbox')).toHaveCount(3)
  await expect(ticked).toHaveCount(0)
  await a.getByRole('button', { name: '全選' }).click()
  await expect(ticked).toHaveCount(3)
  await a.getByRole('button', { name: '全部取消' }).click()
  await expect(ticked).toHaveCount(0)
  await a.getByRole('button', { name: '全選' }).click()
  await a.getByRole('checkbox', { name: '乙' }).uncheck()
  await expect(a.getByRole('button', { name: '全選' })).toBeVisible()
  await a.getByLabel('去哪裡').fill('台灣')
  await a.getByLabel('旅程名稱').fill('測試旅程')
  await a.getByLabel('開始日期').fill('2027-02-10')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(crew(a)).toHaveText([/甲/, /丙/])
  await toDays(a)

  await b.goto('/')
  await signIn(b, password, '乙')
  await b.getByRole('link', { name: /測試旅程/ }).click()
  await toDays(b)
  await addStops(b, '安平古堡')
  await expect(a.getByRole('listitem', { name: '安平古堡', exact: true })).toBeVisible()
  await goPack(b)
  await expect(b.getByRole('heading', { name: '甲的清單' })).toBeVisible()
  await expect(b.getByLabel('想帶什麼？')).toHaveCount(0)

  await a.getByRole('button', { name: '旅程設定' }).click()
  await a.getByRole('checkbox', { name: '乙' }).click()
  await expect(crew(a)).toHaveText([/甲/, /乙/, /丙/])
  await b.getByRole('button', { name: '乙 0 / 3' }).click()
  await expect(b.getByRole('heading', { name: '我的清單' })).toBeVisible()
  await expect(b.getByLabel('想帶什麼？')).toBeVisible()
  await a.getByRole('checkbox', { name: '甲' }).click()
  await expect(crew(a)).toHaveText([/乙/, /丙/])
  await a.getByRole('checkbox', { name: '丙' }).click()
  await expect(crew(a)).toHaveText([/乙/])
  await expect(a.getByRole('checkbox', { name: '乙' })).toBeDisabled() // 至少留一位
})

test('換密碼並讓其他手機登出：開著的手機下次更新就要重新輸入', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family, tripUrl } = await makeTrip(a)
  await joinAs(b, family, '乙')
  await a.goto('/family')
  await a.getByText('換家庭密碼').click()
  await a.getByLabel(/^新密碼/).fill('短短')
  await a.getByRole('button', { name: '換密碼' }).click()
  await expect(a.getByText('密碼至少要 8 個字')).toBeVisible()
  const fresh = `${family.password}-new`
  await a.getByLabel(/^新密碼/).fill(fresh)
  await a.getByRole('checkbox', { name: /其他手機一起登出/ }).check()
  await a.getByRole('button', { name: '換密碼' }).click()
  await expect(a.getByText(`密碼換成「${fresh}」了`)).toBeVisible()
  await b.goto(tripUrl)
  await expect(b.getByRole('heading', { name: '現在看不到這趟旅程' })).toBeVisible()
  await b.getByLabel('家庭密碼', { exact: true }).fill(fresh)
  await b.getByRole('button', { name: '進入', exact: true }).click()
  await expect(b.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
  await a.goto(tripUrl)
  await toDays(a)
  await expect(a.getByRole('heading', { level: 1, name: '測試旅程' })).toBeVisible()
})

test('任何家人都能刪除旅程，其他家人會看到已經刪除', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  const { family } = await makeTrip(a)
  await joinAs(b, family, '乙')
  await b.getByRole('button', { name: '旅程設定' }).click()
  await b.getByRole('button', { name: '刪除旅程' }).click()
  await b.getByRole('dialog').getByRole('button', { name: '刪除旅程' }).click()
  await b.waitForURL((u) => u.pathname === '/')
  await expect(b.getByText('還沒有旅程')).toBeVisible()
  await expect(a.getByRole('heading', { name: '這趟旅程已經刪除' })).toBeVisible()

  // 30 天內，任何家人都可以在首頁救回來
  await a.goto('/')
  await a.getByText('最近刪除（1）').click()
  await expect(a.getByText('還有 30 天可以救回')).toBeVisible()
  await expectNoSideScroll(a)
  await a.getByRole('button', { name: '救回「測試旅程」' }).click()
  await expect(a.getByRole('link', { name: '測試旅程' })).toBeVisible()
  await expect(a.getByText(/最近刪除/)).toHaveCount(0)
})

test('日期不對時說明原因，不會送出', async ({ phone }) => {
  const a = await phone()
  await a.goto('/new')
  await signIn(a, makeFamily(['甲']), '甲')
  await a.getByLabel('旅程名稱').fill('測試旅程')
  await a.getByLabel('開始日期').fill('2027-02-10')
  await a.getByLabel('結束日期').fill('2027-02-09')
  await a.getByLabel('去哪裡').fill('台灣')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(a.getByText('結束日期不能早於開始日期')).toBeVisible()
  await a.getByLabel('結束日期').fill('2027-03-15')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(a.getByText('一趟旅程最多 30 天')).toBeVisible()
  await a.getByLabel('結束日期').fill('2027-02-10')
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(a.getByText('請選誰要一起去')).toBeVisible()
})

test('去哪裡填國家或城市，時區自動帶出來；沒內建的上網查，查不到才自己選', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await a.context().route(/nominatim\.openstreetmap\.org/, (r) => {
    const city = new URL(r.request().url()).searchParams.get('q') === '布加勒斯特'
    return r.fulfill({ json: city ? [{ name: '布加勒斯特', lat: '44.4', lon: '26.1', importance: 0.76, address: { country_code: 'ro' } }] : [], headers: { 'access-control-allow-origin': '*' } })
  })
  await a.goto('/new')
  await signIn(a, makeFamily(['甲']), '甲')
  const [where, zone] = [a.getByLabel('去哪裡'), a.getByLabel('時區')]
  await expect(zone).toHaveValue('')
  await where.fill('草津溫泉')
  await expect(zone).toHaveValue('Asia/Tokyo')
  await where.fill('巴西')
  await expect(zone).toHaveValue('America/Sao_Paulo')
  await expect(a.getByText('巴西有好幾個時區，寫上城市會更準。')).toBeVisible()
  await where.fill('布加勒斯特')
  await where.blur()
  await expect(a.getByText('查到在羅馬尼亞')).toBeVisible()
  await expect(zone).toHaveValue('Europe/Bucharest')
  await where.fill('外婆家')
  await where.blur()
  await expect(a.getByText('找不到這個地方，請自己選')).toBeVisible()
  await expect(zone).toHaveValue('')
  await expectNoSideScroll(a)
  await a.getByLabel('旅程名稱').fill('測試旅程')
  await a.getByLabel('開始日期').fill('2027-02-10')
  await a.getByRole('button', { name: '全選' }).click()
  await a.getByRole('button', { name: '建立旅程' }).click()
  await expect(a).toHaveURL(/\/new/)
  await zone.selectOption({ label: '印尼峇里島' })
  await expect(a.getByText('找不到這個地方')).toHaveCount(0)
  await a.getByRole('button', { name: '建立旅程' }).click()
  await a.waitForURL(/\/trip\?id=/)
  await a.getByRole('button', { name: '旅程設定' }).click()
  await expect(where).toHaveValue('外婆家')
  await expect(zone).toHaveValue('Asia/Makassar')
})

for (const width of [320, 390])
  test(`寬度 ${width}：開始和結束日期不會疊在一起，也不超出格子`, async ({ phone }) => {
    const a = await phone({ width })
    await a.goto('/new')
    await signIn(a, makeFamily(['甲']), '甲')
    const [start, end] = [a.getByLabel('開始日期'), a.getByLabel('結束日期')]
    for (const box of [start, end]) {
      // 這兩個樣式讓 iPhone 的日期格子照格子寬度縮
      expect(await box.evaluate((el) => [getComputedStyle(el).appearance, getComputedStyle(el).minWidth])).toEqual(['none', '0px'])
    }
    const [s, e, tile] = [(await start.boundingBox())!, (await end.boundingBox())!, (await a.locator('form .tile').first().boundingBox())!]
    expect(s.x + s.width <= e.x || s.y + s.height <= e.y).toBe(true)
    expect(e.x + e.width).toBeLessThanOrEqual(tile.x + tile.width)
  })

test('八位家人的大頭貼都在，沒有網路時首頁也看得到自己和旅程', async ({ phone }) => {
  const a = await phone()
  const me = `甲${Date.now()}`
  await makeTrip(a, { me, others: ['乙', '丙', '丁', '戊', '己', '庚', '辛'] })
  await a.goto('/')
  await expect(a.getByRole('link', { name: /測試旅程/ })).toBeVisible()
  await a.route(/\/rest\/v1\//, (r) => r.abort())
  await a.goto('/')
  await expect(a.getByText('現在連不上，先顯示這支手機存過的旅程')).toBeVisible()
  await expect(a.getByRole('link', { name: new RegExp(`^${me}`) })).toBeVisible()
  await expect(a.getByRole('link', { name: /測試旅程/ })).toBeVisible()
})

for (const width of [360, 390, 1280])
  test(`登入、首頁、家人、建立旅程在寬度 ${width} 沒有橫向捲動`, async ({ phone }) => {
    const a = await phone({ width })
    const long = '很長的名字'.repeat(8)
    const password = makeFamily([long, 'W'.repeat(40), '丙', '丁', '戊', '己', '庚', '辛'])
    await a.goto('/')
    await expect(a.getByLabel('家庭密碼', { exact: true })).toBeVisible()
    await expectNoSideScroll(a)
    await a.getByLabel('家庭密碼', { exact: true }).fill(password)
    await a.getByRole('button', { name: '進入', exact: true }).click()
    await expect(a.getByRole('heading', { name: '你是誰？' })).toBeVisible()
    await expectNoSideScroll(a)
    await a.getByRole('button', { name: long }).click()
    await expect(a.getByRole('link', { name: '建立新旅程' })).toBeVisible()
    await expectNoSideScroll(a)
    await a.goto('/family')
    await a.getByText('換家庭密碼').click()
    await expectNoSideScroll(a)
    await a.goto('/new')
    await expect(a.getByRole('checkbox')).toHaveCount(8)
    await expectNoSideScroll(a)
  })

test('大頭貼的圖填滿原本的大小，外面沒有多出來的框', async ({ phone }) => {
  const a = await phone()
  const password = makeFamily(['甲', '乙'])
  sql(`update public.people set avatar_rev = 1, avatar = 'data:image/png;base64,${PNG.toString('base64')}'
    where family_id = (select id from public.families where password_hash = private.password_hash(${quote(password)}))`)
  await a.goto('/')
  await a.getByLabel('家庭密碼', { exact: true }).fill(password)
  await a.getByRole('button', { name: '進入', exact: true }).click()
  const face = a.getByRole('list', { name: '家人' }).locator('.avatar img').first()
  await expect(face).toBeVisible()
  expect(await face.evaluate((i) => getComputedStyle(i).borderTopWidth)).toBe('0px')
})
