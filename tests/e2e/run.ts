/** 整套流程：開通 → 新增 → 修改 → 重複行程 → 提醒 → 搜尋 → Siri → Claude 連接器 → 小工具 → 離線 → 登出。先 npm run build 再執行 npm run test:e2e */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { chromium, type Page } from 'playwright'
import { startBackend } from './backend.ts'
import { runWidget } from './scriptable.ts'

const SHOTS = process.env.SHOTS ?? 'test-results'
const SITE = 'http://localhost:3105'
const CODE = 'e2e-code'
const PASSWORD = '端對端測試用密碼'
mkdirSync(SHOTS, { recursive: true })

const DAY = 86_400_000
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10) // 台灣的今天
const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00Z`) + n * DAY).toISOString().slice(0, 10)
const sunday = add(today, -new Date(`${today}T00:00Z`).getUTCDay())
const say = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日`

const backend = await startBackend(3106, CODE)
const site = spawn('node_modules/.bin/next', ['start', '-p', '3105'], { env: { ...process.env, SUPABASE_URL: 'http://127.0.0.1:3106', SUPABASE_PUBLISHABLE_KEY: 'x' }, stdio: ['ignore', 'pipe', 'inherit'] })
for (let i = 0; ; i++) {
  if (await fetch(SITE).then((r) => r.ok, () => false)) break
  assert(i < 100, '網站沒有啟動')
  await new Promise((r) => setTimeout(r, 200))
}
const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string> }) // 沒有語系時，中文檔名會變成 download
const phone = { viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'zh-TW', timezoneId: 'Asia/Taipei' }
let step = ''
const test = async (name: string, job: () => Promise<void>) => { step = name; const from = Date.now(); await job(); console.log('✓', name, `${((Date.now() - from) / 1000).toFixed(1)}s`) }

try {
  const context = await browser.newContext({ ...phone, permissions: ['clipboard-read', 'clipboard-write'] })
  // 測試環境連不到推播服務，所以用假的訂閱；真正的加密和送出在 tests/db/push.test.ts
  await context.addInitScript(() => {
    const fake = { endpoint: 'https://push.test/e2e', toJSON: () => ({ endpoint: 'https://push.test/e2e', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { localStorage.removeItem('fake-push'); return true } }
    // 無介面的瀏覽器一律拒絕通知
    Object.defineProperty(Notification, 'permission', { get: () => localStorage.getItem('fake-permission') ?? 'default' })
    Notification.requestPermission = async () => { localStorage.setItem('fake-permission', 'granted'); return 'granted' }
    PushManager.prototype.getSubscription = async () => (localStorage.getItem('fake-push') ? fake : null) as never
    PushManager.prototype.subscribe = async (o) => { localStorage.setItem('fake-push', String((o!.applicationServerKey as Uint8Array).length)); return fake as never }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const shot = (name: string, p: Page = page) => p.waitForTimeout(350).then(() => p.screenshot({ path: `${SHOTS}/${name}.png` }))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
  const create = async (title: string, day: string, o: { from?: string; to?: string; kind?: string; until?: string; repeat?: string } = {}) => {
    await button('新增行程').click()
    await page.getByLabel('名稱').fill(title)
    if (o.kind) await page.getByRole('radio', { name: o.kind }).click()
    await page.getByLabel('開始日期').fill(day)
    if (o.until) await page.getByLabel('結束日期').fill(o.until)
    if (o.from) {
      await page.getByRole('switch').click()
      await page.getByLabel('開始時間').fill(o.from)
      await page.getByLabel('結束時間').fill(o.to ?? '')
    }
    if (o.repeat) await page.getByLabel('重複', { exact: true }).selectOption({ label: o.repeat })
    await button('儲存').click()
    // 跟前面建立的行程重疊時會先問
    await page.waitForFunction(() => !document.querySelector('dialog[open]') || [...document.querySelectorAll('button')].some((b) => b.textContent === '還是儲存'))
    if (await button('還是儲存').count()) await button('還是儲存').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }
  const bars = (title: string) => page.locator('.bar', { hasText: title })

  await test('沒有開通連結時不能設定密碼', async () => {
    await page.goto(SITE)
    await page.getByText('還沒開通').waitFor()
  })
  await test('用開通連結設定密碼', async () => {
    await page.goto('about:blank')
    await page.goto(`${SITE}/#setup=${CODE}`)
    await page.getByLabel('密碼', { exact: true }).fill(PASSWORD)
    await shot('登入')
    await button('開始使用').click()
    await page.getByText('沒有行程').waitFor()
    assert.equal(new URL(page.url()).hash, '')
  })
  await test('新增各種行程，月曆上看得到', async () => {
    await create('部門週會', add(sunday, 1), { from: '09:30', to: '10:30', repeat: '每週' })
    await create('健身房', add(sunday, 2), { from: '19:00', kind: '運動' })
    await create('台南旅行', add(sunday, 11), { until: add(sunday, 13), kind: '生活' })
    await create('特休', add(sunday, 12), { kind: '其他' })
    for (const [t, from] of [['專案評審', '10:00'], ['客戶會議', '14:00'], ['晚餐約會', '18:30'], ['繳電費', '21:00'], ['一對一會議', '08:00']]) await create(t, add(sunday, 10), { from, kind: t === '晚餐約會' ? '生活' : t === '繳電費' ? '其他' : '工作' })
    assert.equal(await bars('台南旅行').count(), 1)
    const wide = (await bars('台南旅行').boundingBox())!.width
    assert(wide > 160, `三天的行程要連成一條，現在寬 ${wide}`)
    await shot('月')
  })
  await test('沒填名稱會提醒；結束比開始早就算隔天', async () => {
    await button('新增行程').click()
    await button('儲存').click()
    await page.getByText('請輸入行程名稱').waitFor()
    await page.getByLabel('名稱').fill('測試')
    await page.getByRole('switch').click()
    await page.getByLabel('開始時間').fill('15:00')
    await page.getByLabel('結束時間').fill('01:00')
    assert.equal(await page.getByLabel('結束日期').inputValue(), add(today, 1))
    await page.getByText('結束在隔天').waitFor()
    await page.getByLabel('開始時間').fill('13:00') // 整段往前移，長度不變
    assert.deepEqual([await page.getByLabel('結束日期').inputValue(), await page.getByLabel('結束時間').inputValue()], [today, '23:00'])
    await page.getByLabel('結束時間').fill('12:00')
    await page.getByLabel('結束時間').fill('14:00')
    assert.equal(await page.getByLabel('結束日期').inputValue(), today)
    await button('取消').click()
  })
  await test('跨過半夜的行程存得起來，隔天也看得到', async () => {
    await create('值夜班', add(sunday, 15), { from: '23:00', to: '01:00' })
    await button(new RegExp(`^${say(add(sunday, 16))} `)).click()
    await page.getByRole('dialog').getByRole('button', { name: /到 01:00\s*值夜班/ }).waitFor()
    await button('關閉').click()
    await button(new RegExp(`^${say(add(sunday, 15))} `)).click()
    await page.getByRole('dialog').getByRole('button', { name: /23:00\s*–01:00\s*值夜班/ }).waitFor()
    await button('關閉').click()
  })
  await test('打到一半碰到外面會先問，不會不見', async () => {
    await button('新增行程').click()
    await page.touchscreen.tap(200, 8)
    await page.getByRole('dialog').waitFor({ state: 'detached' }) // 什麼都沒打就直接關
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('很重要的事')
    await page.touchscreen.tap(200, 8)
    await page.getByText('還沒儲存，要放棄嗎？').waitFor()
    await shot('要放棄嗎')
    await button('繼續編輯').click()
    assert.equal(await page.getByLabel('名稱').inputValue(), '很重要的事')
    await page.keyboard.press('Escape')
    await button('放棄').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    assert.equal(await bars('很重要的事').count(), 0)
  })
  await test('直接打一句話：按鍵盤的完成會填好，還不會存', async () => {
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('明天下午三點看牙醫')
    await page.getByText(/^會存成：明天.*下午3點，看牙醫/).waitFor()
    assert.equal(await page.getByLabel('開始時間').inputValue(), '15:00') // 欄位跟著句子變
    await shot('新增')
    await page.getByLabel('備註').fill('帶健保卡')
    assert.equal(await page.getByLabel('名稱').inputValue(), '看牙醫') // 動了別的欄位，聽懂的結果就留下來
    await page.getByLabel('名稱').fill('明天下午三點看牙醫')
    await page.keyboard.press('Enter')
    assert.equal(await page.getByLabel('備註').inputValue(), '帶健保卡')
    assert.equal(await page.getByLabel('名稱').inputValue(), '看牙醫')
    assert.equal(await page.getByLabel('開始日期').inputValue(), add(today, 1))
    assert.equal(await page.getByLabel('開始時間').inputValue(), '15:00')
    assert.equal(await page.getByLabel('提醒').inputValue(), '30')
    assert.equal(await page.getByRole('radio', { name: '生活' }).getAttribute('aria-checked'), 'true')
    await button('儲存').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })
  await test('直接打一句話就按儲存，也存到對的日期；存到別的月份可以跳過去看', async () => {
    const far = add(today, 65)
    await button('新增行程').click()
    await page.getByLabel('名稱').fill(`${say(far)}早上七點半看牙醫`)
    await button('儲存').click()
    await page.getByRole('status').getByText(`已儲存：${say(far)} 週`).waitFor()
    await shot('已儲存')
    await button('查看').click()
    await button(new RegExp(`^${say(far)} .*個行程`)).click()
    await page.getByRole('dialog').getByRole('button', { name: /07:30\s*看牙醫/ }).waitFor()
    await button('關閉').click()
    await button('回到今天').click()
  })
  await test('可以照原文存，不解讀', async () => {
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('明天會更好')
    await button('照原文').click()
    await button('儲存').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await button(new RegExp(`^${say(today)} `)).click()
    await page.getByRole('dialog').getByRole('button', { name: /明天會更好/ }).click()
    await button('刪除行程').click()
    await button('刪除').click()
    await page.getByText('這天沒有行程').waitFor() // 刪掉後回到當天的清單
    await button('關閉').click()
  })
  await test('點某一天看清單，再修改', async () => {
    await button(new RegExp(`^${say(add(sunday, 10))} .*5 個行程`)).click()
    assert.deepEqual(await page.locator('.items.day .time').allTextContents(), ['08:00', '10:00', '14:00', '18:30', '21:00'])
    await shot('單日')
    await page.getByRole('dialog').getByRole('button', { name: /客戶會議/ }).click()
    await button('取消').click()
    await page.getByRole('dialog').getByRole('button', { name: /客戶會議/ }).click() // 取消後回到清單
    await page.getByLabel('名稱').fill('客戶簡報')
    await button('儲存').click()
    await page.getByRole('dialog').getByRole('button', { name: /客戶簡報/ }).waitFor()
    await button('關閉').click()
  })
  await test('週檢視顯示時間，左右滑可以換週', async () => {
    await button('週').click()
    await page.getByRole('heading', { level: 1 }).getByText(`${say(sunday)}–`).waitFor()
    await shot('週')
    const swipe = (x1: number, x2: number) => page.locator('main').evaluate((el, [a, b]) => {
      const fire = (type: string, x: number, key: string) => el.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { [key]: [{ clientX: x, clientY: 400 }], touches: type === 'touchstart' ? [{ clientX: x, clientY: 400 }] : [] }))
      fire('touchstart', a, 'changedTouches'); fire('touchend', b, 'changedTouches')
    }, [x1, x2])
    await swipe(300, 100)
    await page.getByRole('heading', { level: 1 }).getByText(`${say(add(sunday, 7))}–`).waitFor()
    await page.getByRole('button', { name: /台南旅行/ }).first().waitFor()
    await shot('下一週')
  })
  await test('重複行程：只改這一次、只刪這一次、全部刪除', async () => {
    const weekly = () => page.getByRole('button', { name: /部門週會/ })
    await weekly().click()
    await page.getByLabel('名稱').fill('部門週會改線上')
    await button('儲存').click()
    await shot('要改哪些')
    await button('只有這一次').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /部門週會改線上/ }).waitFor()
    await page.keyboard.press('ArrowRight')
    await page.getByRole('heading', { level: 1 }).getByText(`${say(add(sunday, 14))}–`).waitFor()
    assert.match((await weekly().textContent())!, /09:30–10:30部門週會$/)
    await weekly().click()
    await button('刪除行程').click()
    await button('只有這一次').click()
    await weekly().waitFor({ state: 'detached' })
    await page.keyboard.press('ArrowRight')
    await weekly().click()
    await page.getByLabel('開始日期').fill(add(sunday, 23)) // 週一改週二
    await button('儲存').click()
    await button('全部').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await button('回到今天').click()
    const row = page.locator('.row').nth(2)
    await row.getByRole('button', { name: /部門週會/ }).click()
    await button('刪除行程').click()
    await button('全部').click()
    await weekly().waitFor({ state: 'detached' })
  })

  let key = ''
  let code = ''
  let claude = ''
  let connector = ''
  await test('設定頁產生小工具程式碼、Siri 金鑰和 Claude 連接金鑰', async () => {
    await button('月').click()
    await button('設定').click()
    await shot('設定')
    for (const name of ['Claude：桌面小工具和新增行程', '桌面小工具：用 Scriptable', '用 Siri 新增']) await page.getByRole('heading', { name }).click()
    await button('產生小工具程式碼').click()
    await button('複製小工具程式碼').click()
    code = await page.evaluate(() => navigator.clipboard.readText())
    assert(!code.includes('__SITE__') && !code.includes('__KEY__') && !code.includes('__OPEN__'))
    await button('產生 Siri 金鑰').click()
    await button('複製金鑰').click()
    key = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(key, /^[0-9a-f]{64}$/)
    await button('產生連接金鑰').click()
    await button('複製連接金鑰').click()
    claude = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(claude, /^[0-9a-f]{64}$/)
    await button('複製連接器網址').click()
    connector = await page.evaluate(() => navigator.clipboard.readText())
    await page.getByRole('dialog').evaluate((d) => d.scrollTo(0, 0))
    await button('完成').click()
  })
  await test('開關通知，匯出備份', async () => {
    await button('設定').click()
    await button('開啟這台裝置的通知').click()
    await button('傳一則測試通知').waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('fake-push')), '65') // 公開金鑰的長度
    await shot('設定-已開通知')
    await button('關閉通知').click()
    await button('開啟這台裝置的通知').waitFor()
    await page.evaluate(() => { navigator.canShare = () => false })
    await page.getByRole('heading', { name: '備份' }).click()
    const [file] = await Promise.all([page.waitForEvent('download'), button('匯出行程').click()])
    assert.match(file.suggestedFilename(), /^每週行程-\d{4}-\d\d-\d\d\.ics$/)
    const text = readFileSync(await file.path(), 'utf8')
    assert(text.startsWith('BEGIN:VCALENDAR') && text.includes('SUMMARY:台南旅行'))
    await button('完成').click()
  })
  await test('每兩週的週二、四，之後全部改成只有週四', async () => {
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('瑜珈課')
    await page.getByLabel('開始日期').fill(add(sunday, 7))
    await page.getByLabel('重複', { exact: true }).selectOption({ label: '每兩週' })
    await button('週二').click()
    await button('週四').click()
    await button('週日').click()
    await page.getByText(`第一次是 ${say(add(sunday, 9))}`).waitFor()
    await shot('新增-每兩週')
    await button('儲存').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    const has = async (n: number) => { await button(new RegExp(`^${say(add(sunday, n))} `)).first().click(); const c = await page.getByRole('dialog').getByRole('button', { name: /瑜珈課/ }).count(); await button('關閉').click(); return c }
    assert.deepEqual([await has(9), await has(11), await has(16), await has(23), await has(25)], [1, 1, 0, 1, 1])
    await button(new RegExp(`^${say(add(sunday, 25))} `)).first().click()
    await page.getByRole('dialog').getByRole('button', { name: /瑜珈課/ }).click()
    await button('週二').click()
    await button('儲存').click()
    await button('全部').click()
    await button('關閉').click()
    assert.deepEqual([await has(9), await has(11), await has(23), await has(25)], [0, 1, 0, 1])
  })
  await test('搜尋：列出接下來和以前的，點了看那一天，再回到結果', async () => {
    await create('看牙醫回診', add(today, -40), { kind: '生活' })
    await button('搜尋和篩選').click()
    await page.getByLabel('搜尋行程').fill('牙醫')
    await page.getByRole('heading', { name: '以前' }).waitFor()
    await shot('搜尋')
    await page.getByRole('dialog').getByRole('button', { name: /看牙醫回診/ }).click()
    await page.getByRole('heading', { name: new RegExp(say(add(today, -40))) }).waitFor()
    await button('返回').click()
    assert.equal(await page.getByLabel('搜尋行程').inputValue(), '牙醫')
    await page.getByLabel('搜尋行程').fill('不存在的東西')
    await page.getByText('找不到「不存在的東西」').waitFor()
    await button('完成').click()
    await button('回到今天').click()
  })
  await test('國定假日標在月曆上', async () => {
    await page.getByLabel('跳到日期').fill('2027-02-10')
    await page.getByRole('heading', { name: '2027年2月' }).waitFor()
    for (const name of ['除夕', '春節', '補假', '二二八']) await page.locator('.bar.holiday', { hasText: name }).first().waitFor()
    await button(/^2月28日 週日，二二八，沒有行程/).click()
    await page.getByRole('heading', { name: /2月28日 週日\s*二二八/ }).waitFor()
    await button('關閉').click()
    await shot('月-假日')
    await button('回到今天').click()
  })
  const siri = (text: string, k = key) => fetch(`${SITE}/api/siri`, { method: 'POST', body: JSON.stringify({ key: k, text }) }).then((r) => r.text())
  await test('Siri 新增後唸出日期，網頁看得到', async () => {
    assert.match(await siri('後天下午兩點到四點技術分享'), /^已新增：後天\d+月\d+日週.，下午2點到下午4點，技術分享。分類是工作。$/)
    assert.match(await siri('後天下午五點帶狗狗洗澡'), /帶狗狗洗澡。新建了「寵物」分類。$/)
    assert.match(await siri('後天下午六點遛狗'), /遛狗。分類是寵物。$/)
    assert.match(await siri('開會', '亂猜的'), /金鑰失效/)
    assert.match(await siri('明天下午三點'), /沒有行程名稱/)
    await page.reload()
    await button(new RegExp(`^${say(add(today, 2))} `)).click()
    await page.getByRole('dialog').getByRole('button', { name: /14:00\s*–16:00\s*技術分享/ }).waitFor()
    await button('關閉').click()
  })

  await test('Claude 連接器讀得到行程，沒有金鑰就不行', async () => {
    const open = (key: string) => {
      const client = new Client({ name: 'e2e', version: '1' })
      return client.connect(new StreamableHTTPClientTransport(new URL(connector), { requestInit: { headers: { authorization: `Bearer ${key}` } } })).then(() => client)
    }
    const { content } = await (await open(claude)).callTool({ name: 'list_events' })
    const { events } = JSON.parse((content as { text: string }[])[0].text)
    assert(events.some((e: { title: string; start: string; end: string }) => e.title === '台南旅行' && e.start === add(sunday, 11) && e.end === add(sunday, 13)))
    await assert.rejects(open('x'))
  })

  await test('打前幾個字就列出以前的，點了一起填好；時間重疊先說', async () => {
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('專案')
    await page.getByLabel('開始日期').fill(add(sunday, 17))
    await page.getByRole('group', { name: '以前打過的行程' }).getByRole('button', { name: /專案評審/ }).waitFor()
    await shot('名稱自動帶出')
    await page.getByRole('button', { name: /專案評審/ }).click()
    assert.deepEqual([await page.getByLabel('名稱').inputValue(), await page.getByLabel('開始時間').inputValue(), await page.getByLabel('開始日期').inputValue()], ['專案評審', '10:00', add(sunday, 17)])
    await page.getByLabel('開始日期').fill(add(sunday, 10))
    await button('儲存').click()
    await page.getByText(/這個時間已經有「專案評審」/).waitFor()
    await shot('時間重疊')
    await button('回去改').click()
    await page.getByLabel('開始日期').fill(add(sunday, 17))
    await page.getByLabel('備註').fill('會議室 https://example.com/room，聯絡 0912-345-678')
    await button('儲存').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })
  await test('備註裡的網址和電話可以點；複製到別天', async () => {
    await button(new RegExp(`^${say(add(sunday, 17))} `)).first().click()
    const sheet = page.getByRole('dialog')
    assert.equal(await sheet.getByRole('link', { name: '打開 example.com' }).getAttribute('href'), 'https://example.com/room')
    assert.equal(await sheet.getByRole('link', { name: '撥打 0912-345-678' }).getAttribute('href'), 'tel:0912345678')
    await shot('單日-連結')
    await sheet.getByRole('button', { name: /專案評審/ }).click()
    await button('複製到別天').click()
    await page.getByLabel('複製到哪一天', { exact: true }).fill(add(sunday, 18))
    await shot('複製')
    await button('複製').click()
    await page.getByText(`已複製到 ${say(add(sunday, 18))}`).waitFor()
    await button('關閉').click()
    await button(new RegExp(`^${say(add(sunday, 18))} `)).first().click()
    await sheet.getByRole('button', { name: /10:00\s*專案評審/ }).waitFor()
    await sheet.getByRole('link', { name: '撥打 0912-345-678' }).waitFor()
    await button('關閉').click()
  })
  await test('按住行程拖到別天，可以復原；重複的會問', async () => {
    const touch = await context.newCDPSession(page)
    const point = (x: number, y: number) => [{ x, y }]
    const drag = async (title: string, day: string, hold = 500, picture = '') => {
      const from = (await bars(title).first().boundingBox())!
      const to = (await page.locator(`main [data-day="${day}"]`).boundingBox())!
      const [x, y] = [from.x + 12, from.y + from.height / 2]
      const [x2, y2] = [to.x + to.width / 2, to.y + 20]
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(x, y) })
      await page.waitForTimeout(hold)
      for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x + ((x2 - x) * i) / 6, y + ((y2 - y) * i) / 6) })
      if (picture) await shot(picture)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const month = await page.getByRole('heading', { level: 1 }).textContent()
    await drag('台南旅行', add(sunday, 15), 500, '拖曳中')
    await page.getByText(`已移到 ${say(add(sunday, 15))}`).waitFor()
    assert.equal(await page.getByRole('dialog').count(), 0) // 放開後不會打開那一天
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), month) // 也不會翻月
    const starts = () => page.evaluate(() => JSON.parse(localStorage.getItem('events')!).filter((e: { title: string }) => e.title === '台南旅行').map((e: { start_date: string; end_date: string }) => [e.start_date, e.end_date]))
    await page.waitForFunction((d) => JSON.parse(localStorage.getItem('events')!).some((e: { title: string; start_date: string }) => e.title === '台南旅行' && e.start_date === d), add(sunday, 15))
    assert.deepEqual(await starts(), [[add(sunday, 15), add(sunday, 17)]])
    await button('復原').click()
    await page.getByText('已復原').waitFor()
    assert.deepEqual(await starts(), [[add(sunday, 11), add(sunday, 13)]])
    await create('游泳', add(sunday, 15), { repeat: '每週' })
    await drag('游泳', add(sunday, 16))
    await page.getByText(/這是重複的行程，要改哪些/).waitFor()
    await shot('拖曳-重複')
    await button('只有這一次').click()
    await page.getByText(`已移到 ${say(add(sunday, 16))}`).waitFor()
    await button('復原').click()
    await page.getByText('已復原').waitFor()
    await button(new RegExp(`^${say(add(sunday, 15))} .*`)).first().click()
    await page.getByRole('dialog').getByRole('button', { name: /游泳/ }).click()
    await button('刪除行程').click()
    await button('全部').click()
    await touch.detach() // 留著的話，之後離線時瀏覽器會以為還有網路
    await button('關閉').click()
  })
  await test('刪錯了可以馬上復原，也能從「最近刪除」救回', async () => {
    const has = async () => { await button(new RegExp(`^${say(add(sunday, 18))} `)).first().click(); const n = await page.getByRole('dialog').getByRole('button', { name: /專案評審/ }).count(); await button('關閉').click(); return n }
    const remove = async () => {
      await button(new RegExp(`^${say(add(sunday, 18))} `)).first().click()
      await page.getByRole('dialog').getByRole('button', { name: /專案評審/ }).click()
      await button('刪除行程').click()
      await button('刪除').click()
      await page.getByText('已刪除：專案評審').waitFor()
    }
    await remove()
    await shot('已刪除')
    await button('復原').click()
    await page.getByText('已復原').waitFor()
    await button('關閉').click()
    assert.equal(await has(), 1)
    await remove()
    await button('關閉').click()
    assert.equal(await has(), 0)
    await button('設定').click()
    await page.getByRole('heading', { name: '最近刪除' }).click()
    await shot('最近刪除')
    await page.locator('.item', { hasText: '專案評審' }).getByRole('button', { name: '救回' }).click()
    await page.getByText('已救回：專案評審').waitFor()
    await button('完成').click()
    assert.equal(await has(), 1)
  })
  await test('生日顯示歲數', async () => {
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('媽媽生日')
    await page.getByLabel('開始日期').fill(add(sunday, 20))
    await page.getByLabel('重複', { exact: true }).selectOption({ label: '每年・生日' })
    await button('儲存').click()
    await page.getByText('請填出生的年份').waitFor()
    const year = Number(add(sunday, 20).slice(0, 4))
    await page.getByLabel('哪一年出生').fill(String(year - 60))
    await page.getByText(`會顯示「媽媽生日 滿 60 歲」`).waitFor()
    await shot('生日')
    await button('儲存').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    assert.equal(await bars('媽媽生日 滿 60 歲').count(), 1)
  })
  await test('自己改分類、只看一類、週一開始、主題、預設提醒', async () => {
    await button('設定').click()
    await page.getByLabel('有時間的行程的預設提醒').selectOption({ label: '1 小時前' })
    await page.getByRole('heading', { name: '分類' }).click()
    await button('增加分類').click()
    assert.equal(await page.getByLabel('第 5 個分類的名稱').inputValue(), '寵物') // 剛剛 Siri 建的
    await page.getByLabel('第 6 個分類的名稱').fill('孩子')
    await button(/^孩子的顏色：/).click()
    await page.getByRole('radio', { name: '粉' }).click()
    await shot('分類')
    await button('儲存分類').click()
    await page.getByText('已儲存。桌面小工具').waitFor()
    await page.getByRole('heading', { name: '外觀' }).click()
    await page.getByRole('switch', { name: '一週從週一開始' }).click()
    await page.getByRole('radio', { name: '薄荷' }).click()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'mint')
    await shot('外觀')
    await button('完成').click()
    assert.equal(await page.locator('.weekdays span').first().textContent(), '一')
    await create('才藝課', add(sunday, 9), { from: '16:00', to: '17:00', kind: '孩子' })
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('events')!).some((e: { title: string; remind: number }) => e.title === '才藝課' && e.remind === 60))
    await shot('月-週一開始-薄荷')
    await button('搜尋和篩選').click()
    await shot('篩選')
    await page.getByRole('radio', { name: '孩子' }).click()
    await page.getByText('只看「孩子」').waitFor()
    assert.deepEqual([await bars('才藝課').count(), await bars('台南旅行').count()], [1, 0])
    await shot('只看一類')
    await button(/只看「孩子」/).click()
    assert.equal(await bars('台南旅行').count(), 1)
    const widget = await fetch(`${SITE}/api/widget`, { headers: { authorization: `Bearer ${/KEY = "([^"]+)"/.exec(code)![1]}` } }).then((r) => r.json())
    assert(widget.monday && Object.values(widget.kinds).some((k) => (k as { name: string }).name === '孩子'))
  })
  await test('用照片當背景，重開還在，也拿得掉', async () => {
    await button('設定').click()
    await page.getByRole('heading', { name: '外觀' }).click()
    const picture = await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 600, height: 1200 }); const g = c.getContext('2d')!; const f = g.createLinearGradient(0, 0, 600, 1200); f.addColorStop(0, '#1e5b8a'); f.addColorStop(0.5, '#f2a65a'); f.addColorStop(1, '#3a1c4a'); g.fillStyle = f; g.fillRect(0, 0, 600, 1200); return c.toDataURL('image/png').split(',')[1] })
    await page.locator('.file input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') })
    await button('拿掉照片').waitFor()
    await button('完成').click()
    await page.reload()
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-photo'))
    await shot('月-照片')
    await button('設定').click()
    await page.getByRole('heading', { name: '外觀' }).click()
    await button('拿掉照片').click()
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-photo'))
    await button('完成').click()
  })
  await test('內建行事曆的訂閱網址，停用後就失效', async () => {
    await button('設定').click()
    await page.getByRole('heading', { name: '在 iPhone 內建行事曆看' }).click()
    await button('產生訂閱網址').click()
    const href = (await page.getByRole('link', { name: '加到行事曆' }).getAttribute('href'))!
    assert.match(href, /^webcal:/)
    const url = href.replace('webcal:', 'http:')
    const text = await fetch(url).then((r) => r.text())
    assert(text.startsWith('BEGIN:VCALENDAR') && text.includes('SUMMARY:媽媽生日 滿 60 歲') && !text.includes('會議室'))
    await shot('訂閱')
    await button('停用網址').click()
    await button('產生訂閱網址').waitFor()
    assert.equal((await fetch(url)).status, 404)
    await button('完成').click()
  })
  await test('傳給 Claude 就能新增，打開 App 看得到', async () => {
    const client = new Client({ name: 'e2e', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(connector), { requestInit: { headers: { authorization: `Bearer ${claude}` } } }))
    const { content } = await client.callTool({ name: 'add_events', arguments: { events: [{ title: '園遊會', start_date: add(sunday, 14), start_time: '09:00', note: '學校操場' }] } })
    assert.equal(JSON.parse((content as { text: string }[])[0].text).added.length, 1)
    await page.reload()
    await bars('園遊會').first().waitFor()
  })

  const fonts = readFileSync('tests/e2e/widget.css', 'utf8')
  const files = new Map<string, string>()
  const draw = async (name: string, o: Omit<Parameters<typeof runWidget>[1], 'screen' | 'files'> & { screen?: [number, number] }) => {
    const out = await runWidget(code, { screen: [402, 874], files, ...o })
    const p = await browser.newPage({ viewport: { width: o.size[0] + 40, height: o.size[1] + 40 }, deviceScaleFactor: 3 })
    await p.setContent(`<style>${fonts}</style><body>${out.html}`)
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: `${SHOTS}/小工具-${name}.png` })
    // 超出小工具或自己的格子，在 iPhone 上就會被切掉或擠扁
    const spill = await p.evaluate(() => {
      const root = document.querySelector('.s')!.getBoundingClientRect()
      return [...document.querySelectorAll('.t, .s')].flatMap((el) => {
        const r = el.getBoundingClientRect()
        const box = el.classList.contains('t') ? el.parentElement!.getBoundingClientRect() : root
        return r.right > box.right + 1 || r.bottom > root.bottom + 0.5 || r.left < box.left - 1 ? [`${el.textContent!.slice(0, 12)} ${Math.round(r.right - box.right)},${Math.round(r.bottom - root.bottom)}`] : []
      })
    })
    await p.close()
    assert.deepEqual(spill, [], `${name}：有內容超出範圍`)
    return out
  }
  await test('小工具：大是一個月，中是一個禮拜', async () => {
    const big = await draw('大', { family: 'large', size: [342, 358] })
    assert(big.texts.includes(`${Number(today.slice(0, 4))}年${Number(today.slice(5, 7))}月`))
    assert(big.texts.includes('台南旅行'))
    assert.equal(decodeURIComponent(big.url), 'shortcuts://run-shortcut?name=打開行程')
    assert(big.refresh.getTime() > Date.now() && big.refresh.getTime() <= Date.now() + 20 * 60_000)
    const next = new Date(Date.parse(`${add(sunday, 10)}T02:30:00Z`)) // 下週三早上 10:30
    await draw('大-深色', { family: 'large', size: [342, 358], dark: true, now: next })
    const mid = await draw('中', { family: 'medium', size: [342, 162], now: next })
    for (const t of ['專案評審', '客戶簡報', '晚餐約會', '繳電費', '台南旅行']) assert(mid.texts.includes(t), `中尺寸少了「${t}」`)
    await draw('大-週', { family: 'large', parameter: '週', size: [342, 358], now: next })
    await draw('小', { family: 'small', size: [162, 162], now: next })
  })
  await test('小工具在各種 iPhone 大小都不會超出範圍', async () => {
    const sizes: [[number, number], number, number, number][] = [[[440, 956], 364, 170, 382], [[393, 852], 338, 158, 354], [[375, 812], 329, 155, 345], [[375, 667], 321, 148, 324]]
    await Promise.all(sizes.map(async ([screen, w, m, l]) => {
      // 2027 年 1 月有六週，是最擠的情況；2 月有五週
      for (const now of [new Date('2027-01-13T02:00:00Z'), new Date('2027-02-10T02:00:00Z')]) {
        const tag = `${screen[1]}-${now.getUTCMonth() + 1}月`
        await draw(`大-${tag}`, { family: 'large', screen, size: [w, l], now })
        await draw(`中-${tag}`, { family: 'medium', screen, size: [w, m], now })
        await draw(`週-${tag}`, { family: 'large', parameter: '週', screen, size: [w, l], now })
      }
    }))
  })
  await test('小工具離線時用上次的資料，金鑰失效時說明', async () => {
    const off = await draw('離線', { family: 'large', size: [342, 358], offline: true })
    assert(off.texts.includes('台南旅行') && off.texts.some((t) => t.startsWith('離線')))
    const bad = await runWidget(code.replace(/KEY = "[^"]+"/, 'KEY = "x"'), { family: 'medium', screen: [402, 874], size: [342, 162], files })
    assert.match(bad.texts[0], /金鑰失效/)
  })
  await test('小工具的金鑰不能新增行程', async () => {
    assert.match(await siri('偷偷新增', /KEY = "([^"]+)"/.exec(code)![1]), /金鑰失效/)
  })

  await test('離線時看得到上次的行程，新增的先存著，有網路就補上', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise((r) => setTimeout(r, 1200))))
    await context.setOffline(true)
    await page.reload()
    await page.getByText('離線，顯示上次的資料').waitFor()
    assert.equal(await bars('台南旅行').count(), 1)
    await button('新增行程').click()
    await page.getByLabel('名稱').fill('離線新增')
    await button('儲存').click()
    await page.getByText('離線，1 個變更等著上傳').waitFor()
    await shot('離線新增')
    await page.reload() // 關掉重開也還在
    await page.getByText('離線，1 個變更等著上傳').waitFor()
    assert.equal(await bars('離線新增').count(), 1)
    await context.setOffline(false)
    await page.getByText('等著上傳').waitFor({ state: 'detached' })
    await page.reload()
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('events') ?? '[]').some((e: { title: string }) => e.title === '離線新增'))
    assert.equal(await bars('離線新增').count(), 1)
  })
  await test('名稱長的行程，有空位就排成好幾行', async () => {
    const long = ['和設計團隊討論新版首頁', '爸爸生日聚餐訂位', 'Dentist appointment']
    for (const [i, title] of long.entries()) await create(title, add(sunday, 16 + i), { from: '11:00' })
    await create('帶爸媽去宜蘭泡溫泉順便逛夜市', add(sunday, 19), { until: add(sunday, 20), kind: '生活' })
    await create('準備下一季的產品規劃簡報和預算表', add(today, 0), { from: '23:58', to: '23:59' })
    const cut = () => page.locator('.bar span').evaluateAll((all) => all.filter((e) => e.scrollHeight > e.clientHeight + 1 || e.getBoundingClientRect().right > e.parentElement!.getBoundingClientRect().right + 1).map((e) => e.textContent))
    const left = await cut()
    for (const title of [...long, '帶爸媽去宜蘭泡溫泉順便逛夜市']) assert(!left.includes(title), `「${title}」沒有完整顯示`)
    const bottom = await page.locator('.next span').evaluate((e) => [e.textContent, e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth])
    assert.deepEqual(bottom, ['準備下一季的產品規劃簡報和預算表', 0, 0])
    await shot('月-長名稱')
  })
  await test('行程很多的週，打開就看到今天；今天還沒開始的排前面', async () => {
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((all) => Promise.all(all.map((r) => r.unregister()))))
    for (let i = 0; i < 4; i++) await create(`每日${'甲乙丙丁'[i]}`, sunday, { from: `00:0${i}`, to: `00:0${i}`, repeat: '每天' })
    await button('週').click()
    const row = (await page.locator('.row.today').boundingBox())!
    const bottom = (await page.locator('.next').boundingBox())!.y
    assert(row.y > 50 && row.y < bottom - 60, `今天在畫面外：${row.y}`)
    await shot('週-很多')
    await button('月').click()
    const cell = (await page.locator('.cell.today').boundingBox())!
    const order = await page.locator('.bar').evaluateAll((all, [x, y, h]) => all.map((e) => ({ r: e.getBoundingClientRect(), t: e.textContent, past: e.classList.contains('past') })).filter(({ r }) => Math.abs(r.x - x) < 5 && r.y > y && r.y < y + h).map(({ past }) => past), [cell.x, cell.y, cell.height])
    assert.equal(order[0], false, '今天第一個應該是還沒開始的')
    assert.deepEqual(order, order.toSorted((a, b) => Number(a) - Number(b)))
  })
  await test('手機橫放時，名稱不會被切一半', async () => {
    await page.setViewportSize({ width: 874, height: 402 })
    await shot('月-橫放')
    const cut = await page.locator('.bar').evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().bottom > e.parentElement!.getBoundingClientRect().bottom + 0.5).length)
    assert.equal(cut, 0)
    const now = (await page.locator('.cell.today').boundingBox())!
    assert(now.y > 50 && now.y < 300, `今天那週在畫面外：${now.y}`)
    await page.setViewportSize({ width: 402, height: 874 })
  })
  await test('電腦上有上下個月的按鈕', async () => {
    const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-TW', timezoneId: 'Asia/Taipei', storageState: await context.storageState() })
    const p = await desk.newPage()
    await p.goto(SITE)
    const title = await p.getByRole('heading', { level: 1 }).textContent()
    await p.getByRole('button', { name: '下一個月' }).click()
    assert.notEqual(await p.getByRole('heading', { level: 1 }).textContent(), title)
    await p.getByRole('button', { name: '上一個月' }).click()
    assert.equal(await p.getByRole('heading', { level: 1 }).textContent(), title)
    await shot('電腦', p)
    await desk.close()
  })
  await test('點通知打開那一天', async () => {
    await page.goto(`${SITE}/?day=${add(sunday, 12)}`)
    await page.getByRole('dialog').getByRole('button', { name: /特休/ }).waitFor()
    assert.equal(new URL(page.url()).search, '')
    await button('關閉').click()
  })
  await test('深色模式和小螢幕', async () => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot('月-深色')
    await page.setViewportSize({ width: 375, height: 667 })
    await shot('月-小螢幕')
    await button('週').click()
    await shot('週-小螢幕')
    await button('月').click()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
    await page.emulateMedia({ colorScheme: 'light' })
  })
  await test('登出後看不到行程，密碼錯誤會提醒，登入後回來', async () => {
    await button('設定').click()
    await button('登出這個裝置').click()
    await page.getByLabel('密碼', { exact: true }).fill('錯的密碼')
    await button('登入').click()
    await page.getByText('密碼不對').waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('events')), null)
    assert.equal((await fetch(`${SITE}/api/events`)).status, 401)
    await page.getByLabel('密碼', { exact: true }).fill(PASSWORD)
    await button('登入').click()
    await bars('台南旅行').waitFor()
  })
  assert.deepEqual(errors, [], '網頁有錯誤')
  console.log('全部通過')
} catch (e) {
  console.error('✗', step, '\n', e)
  const pages = browser.contexts()[0]?.pages()
  await pages?.[0]?.screenshot({ path: `${SHOTS}/失敗.png` }).catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
  site.kill()
  backend.close()
}
