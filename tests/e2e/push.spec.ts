import type { Page } from '@playwright/test'
import { sql } from '../db/sql'
import { expect, expectNoSideScroll, makeTrip, test } from './helpers'

const KEY = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
test.beforeAll(() => sql(`insert into private.push_keys (keys) values ('{"public":"${KEY}","private":{}}') on conflict do nothing`))

const sheet = (p: Page) => p.getByRole('region', { name: '手機通知' })
const names = ['明天的行程', '快到時間了', '家人改了行程']
/** 從首頁按齒輪進去 */
async function open(p: Page) {
  await p.goto('/')
  await p.getByRole('link', { name: '設定', exact: true }).click()
}
/** 測試用的瀏覽器連不到真的推播服務，所以訂閱這一步用假的；其他都是真的 */
async function fakeService(p: Page, permission: 'granted' | 'denied' = 'granted') {
  await p.addInitScript((answer) => {
    Object.defineProperty(Notification, 'permission', { get: () => sessionStorage.getItem('permission') ?? 'default' })
    Notification.requestPermission = async () => (sessionStorage.setItem('permission', answer), answer)
    const make = (endpoint: string) => ({
      endpoint, toJSON: () => ({ keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) } }),
      unsubscribe: async () => (localStorage.removeItem('fake'), true),
    })
    PushManager.prototype.getSubscription = async () => (localStorage.getItem('fake') ? make(localStorage.getItem('fake')!) : null) as unknown as PushSubscription
    PushManager.prototype.subscribe = async (o) => {
      if (!o?.userVisibleOnly || String(o.applicationServerKey).length !== 87) throw new Error('bad options')
      localStorage.setItem('fake', `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`)
      return make(localStorage.getItem('fake')!) as unknown as PushSubscription
    }
  }, permission)
  await p.reload()
}
const saved = (endpoint: string) => sql(`select tomorrow, soon, edits_at is not null from private.push_subs where endpoint = '${endpoint}'`)

test('三個開關預設都關；打開才問，重開還記得，換了訂閱會自己補登記，全關就刪掉', async ({ phone }) => {
  const a = await phone({ width: 360 })
  await makeTrip(a, { whole: true })
  await fakeService(a)
  await open(a)
  for (const name of names) {
    await expect(sheet(a).getByRole('switch', { name })).toBeEnabled()
    await expect(sheet(a).getByRole('switch', { name })).not.toBeChecked()
  }
  expect(await a.evaluate(() => sessionStorage.getItem('permission'))).toBeNull()
  await expectNoSideScroll(a)
  await sheet(a).getByRole('switch', { name: '快到時間了' }).click()
  const endpoint = () => a.evaluate(() => localStorage.getItem('fake')!)
  await expect.poll(async () => saved(await endpoint())).toBe('f|t|f')
  await expect(sheet(a).getByRole('switch', { name: '明天的行程' })).toBeEnabled()

  const old = await endpoint()
  await a.evaluate(() => localStorage.setItem('fake', 'https://fcm.googleapis.com/fcm/send/' + crypto.randomUUID()))
  await a.reload()
  await expect.poll(async () => saved(await endpoint())).toBe('f|t|f')
  expect(saved(old)).toBe('')
  await open(a)
  await expect(sheet(a).getByRole('switch', { name: '快到時間了' })).toBeChecked()
  const last = await endpoint()
  await sheet(a).getByRole('switch', { name: '快到時間了' }).click()
  await expect.poll(() => saved(last)).toBe('')
  expect(await endpoint()).toBeNull()
})

test('不吵的時間用滑的選，平日假日分開，重開還記得；關掉就整晚都通知', async ({ phone }) => {
  const a = await phone({ width: 320 })
  await makeTrip(a, { whole: true })
  await fakeService(a)
  await open(a)
  const quiet = sheet(a).getByRole('switch', { name: '晚上不吵' })
  const row = (day: string) => sheet(a).getByRole('button', { name: new RegExp(`^${day}`) })
  const dial = (name: string) => sheet(a).getByRole('radiogroup', { name })
  const stored = async () => sql(`select quiet from private.push_subs where endpoint = '${await a.evaluate(() => localStorage.getItem('fake'))}'`)
  /** 手指滑過 n 格 */
  const swipe = async (name: string, n: number) => {
    await dial(name).hover()
    await a.mouse.wheel(0, n * 44)
  }
  await expect(sheet(a).getByRole('switch', { name: '家人改了行程' })).toBeEnabled()
  await expect(quiet).toHaveCount(0)
  await sheet(a).getByRole('switch', { name: '家人改了行程' }).click()
  await expect(quiet).toBeChecked()
  await expect(row('平日')).toHaveText('平日22:00到07:00')
  await expect(dial('幾點開始不吵')).toHaveCount(0)

  await row('假日').click()
  await expect(dial('幾點開始不吵').getByRole('radio', { name: '22:00' })).toBeChecked()
  await dial('幾點結束').scrollIntoViewIfNeeded()
  await swipe('幾點開始不吵', 2)
  await expect(row('假日')).toHaveText('假日00:00到07:00')
  await swipe('幾點結束', 3)
  await expect(row('假日')).toHaveText('假日00:00到10:00')
  await expect.poll(stored).toBe('{22,7,0,10}')
  // 用點的也可以
  await dial('幾點結束').getByText('09:00').click()
  await expect.poll(stored).toBe('{22,7,0,9}')
  await expect(dial('幾點結束').getByRole('radio', { name: '09:00' })).toBeChecked()
  await expectNoSideScroll(a)

  // 換一列時，前一列收起來
  await row('平日').click()
  await expect(row('假日')).toHaveAttribute('aria-expanded', 'false')
  await expect(dial('幾點開始不吵').getByRole('radio', { name: '22:00' })).toBeChecked()
  // 還沒停下來存好就收起來，也要存到
  await swipe('幾點開始不吵', 1)
  await expect(row('平日')).toHaveText('平日23:00到07:00')
  await row('平日').click()
  await expect(dial('幾點開始不吵')).toHaveCount(0)
  await expect.poll(stored).toBe('{23,7,0,9}')

  await a.reload()
  await expect(row('假日')).toHaveText('假日00:00到09:00')
  await quiet.click()
  await expect.poll(stored).toBe('{}')
  await expect(row('平日')).toHaveCount(0)
  await quiet.click()
  await expect.poll(stored).toBe('{22,7,22,7}')
})

test('不允許時說明怎麼打開，開關回到關', async ({ phone }) => {
  const a = await phone()
  await makeTrip(a, { whole: true })
  await fakeService(a, 'denied')
  await open(a)
  await sheet(a).getByRole('switch', { name: '明天的行程' }).click()
  await expect(sheet(a)).toContainText('這支手機擋掉了通知')
  await expect(sheet(a).getByRole('switch', { name: '明天的行程' })).not.toBeChecked()
  await expect(sheet(a).getByRole('switch', { name: '明天的行程' })).toBeDisabled()
})

test('iPhone 還沒加到主畫面：先教怎麼加', async ({ browser }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 } })
  const p = await context.newPage()
  await makeTrip(p, { whole: true })
  await open(p)
  await expect(sheet(p)).toContainText('加入主畫面')
  await expect(sheet(p).getByRole('switch', { name: '明天的行程' })).toBeDisabled()
  await context.close()
})

test('收到時真的跳出通知，內容正確', async ({ playwright, baseURL }) => {
  // 預設的精簡瀏覽器一律不准通知，這一項要用完整的
  const browser = await playwright.chromium.launch({ channel: 'chromium' })
  const context = await browser.newContext()
  await context.grantPermissions(['notifications'], { origin: baseURL! })
  const p = await context.newPage()
  await p.goto(baseURL!)
  await p.evaluate(() => navigator.serviceWorker.ready)
  const message = { title: '乙改了「測試旅程」', body: '第 2 天加了「泡溫泉」', tag: 'edits:1', url: '/trip?id=1' }
  // 等通知顯示完才查：顯示到一半就查 getNotifications，瀏覽器會把那一筆從清單清掉
  await context.serviceWorkers()[0]!.evaluate(async (data) => {
    const sw = self as unknown as { registration: ServiceWorkerRegistration; PushEvent: new (type: string, init: { data: string }) => Event }
    const show = sw.registration.showNotification
    let shown: Promise<void> | undefined
    sw.registration.showNotification = function (...args) { return (shown = show.apply(this, args)) }
    self.dispatchEvent(new sw.PushEvent('push', { data }))
    await shown
  }, JSON.stringify(message))
  await expect.poll(() => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.tag, n.data.url]))).toEqual([[message.title, message.body, message.tag, message.url]])
  await browser.close()
})
