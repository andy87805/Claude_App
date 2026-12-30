import { type Browser, type Locator, type Page, expect, test as base } from '@playwright/test'
import { makeFamily } from '../db/sql'

type Phone = (opts?: { width?: number; height?: number; calm?: boolean }) => Promise<Page>

/** phone()：一支全新的手機（獨立的瀏覽器環境）。測試結束時檢查沒有任何網頁錯誤 */
export const test = base.extend<{ phone: Phone }>({
  phone: async ({ browser }: { browser: Browser }, use) => {
    const errors: string[] = []
    const contexts: { close(): Promise<void> }[] = []
    await use(async ({ width = 390, height = 844, calm = false } = {}) => {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, reducedMotion: calm ? 'reduce' : 'no-preference', permissions: ['clipboard-read', 'clipboard-write'] })
      contexts.push(context)
      await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
      // 不連真的天氣服務；要測天氣的自己再攔截一次
      await context.route(/open-meteo\.com/, (r) => r.abort())
      // 不連真的地圖和地點查詢；要測地圖的自己再攔截一次
      await context.route(/openstreetmap\.org/, (r) => r.abort())
      // 不連真的照片來源；要測照片的自己再攔截一次
      await context.route(/wikipedia\.org|wikimedia\.org|taiwanstay\.net\.tw/, (r) => r.abort())
      // 不連真的匯率服務；要測匯率的自己再攔截一次
      await context.route(/open\.er-api\.com/, (r) => r.abort())
      const page = await context.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('dialog', (d) => errors.push(`跳出對話框：${d.message()}`) && void d.dismiss())
      return page
    })
    await Promise.all(contexts.map((c) => c.close()))
    expect(errors).toEqual([])
  },
})
export { expect }

/** 台灣的今天加上幾天 */
export const taiwan = (plus: number) => new Date(Date.now() + 8 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10)

export type FamilyLogin = { password: string; tripUrl: string }
export type Made = { tripUrl: string; family: FamilyLogin }

/** 在目前的畫面輸入家庭密碼，再選自己是誰 */
export async function signIn(page: Page, password: string, who: string) {
  await page.getByLabel('家庭密碼', { exact: true }).fill(password)
  await page.getByRole('button', { name: '進入', exact: true }).click()
  await page.getByRole('list', { name: '家人' }).getByRole('button', { name: who, exact: true }).first().click()
}

/** 還沒出發的旅程打開時先看到「旅程」，切到第 1 天。旅行期間本來就停在今天，不動 */
export async function toDays(page: Page) {
  const rail = page.getByRole('navigation', { name: /選擇/ })
  await expect(rail.locator('[aria-current]')).toBeVisible()
  if (await rail.getByRole('button', { name: '旅程' }).getAttribute('aria-current')) await rail.getByRole('button', { name: /^第 1 天/ }).click()
}

/** 打包在「旅程」裡面 */
export async function goPack(page: Page) {
  await page.getByRole('button', { name: '旅程', exact: true }).click()
  await page.getByRole('button', { name: /^打包行李/ }).click()
  await expect(page.locator('.luggage')).toBeVisible()
}

/** 新的家庭，用畫面登入並建立一趟 2027-02-10 開始、預設三天的旅程，最後停在第 1 天；whole 則停在「旅程」 */
export async function makeTrip(page: Page, opts: { name?: string; me?: string; others?: string[]; start?: string; end?: string; where?: string; whole?: boolean } = {}): Promise<Made> {
  const { name = '測試旅程', where = '台灣', whole = false, me = '甲', others = ['乙', '丙'], start = '2027-02-10', end = '2027-02-12' } = opts
  const password = makeFamily([me, ...others])
  await page.goto('/new')
  await signIn(page, password, me)
  await page.getByLabel('旅程名稱').fill(name)
  await page.getByLabel('開始日期').fill(start)
  await page.getByLabel('結束日期').fill(end)
  await page.getByLabel('去哪裡').fill(where)
  await page.getByRole('button', { name: '全選' }).click()
  await page.getByRole('button', { name: '建立旅程' }).click()
  await page.waitForURL(/\/trip\?id=/)
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  if (!whole) await toDays(page)
  return { tripUrl: page.url(), family: { password, tripUrl: page.url() } }
}

/** 另一支手機：打開家人傳的旅程網址，輸入密碼、選自己 */
export async function joinAs(page: Page, { password, tripUrl }: FamilyLogin, who: string, whole = false) {
  await page.goto(tripUrl)
  await signIn(page, password, who)
  await expect(page.getByRole('button', { name: '旅程設定' })).toBeVisible()
  if (!whole) await toDays(page)
}

/** 家人在旅程設定裡產生客人連結 */
export async function inviteLink(page: Page): Promise<string> {
  const open = page.getByRole('button', { name: '旅程設定' })
  if ((await open.getAttribute('aria-expanded')) === 'false') await open.click()
  await page.getByRole('button', { name: '產生邀請連結' }).click()
  return page.getByLabel('邀請連結').inputValue()
}

/** 客人用連結進來 */
export async function visit(page: Page, invite: string, name: string) {
  await page.goto(invite)
  await page.getByLabel('你的名字').fill(name)
  await page.getByRole('button', { name: '進入行程' }).click()
  await page.waitForURL(/\/trip\?id=/)
  await toDays(page)
}

/** 等進場動畫播完，位置和大小才量得準 */
export const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity || a.playState !== 'running'))

/** 像手指一樣，在同一個位置很快點兩下 */
export async function doubleTap(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded()
  await settled(page)
  const { x, y, width, height } = (await target.boundingBox())!
  await page.mouse.dblclick(x + width / 2, y + height / 2, { delay: 60 })
  await page.waitForTimeout(500)
}

export async function expectNoSideScroll(page: Page) {
  await settled(page)
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  expect(scroll, '不應該能左右捲動').toBeLessThanOrEqual(client!)
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a, input:not([type=file]):not([type=radio]):not([type=checkbox]), select, textarea')]
      .filter((e) => e.offsetParent !== null && !e.closest('.leaflet-control-attribution')) // 地圖出處是一行小字裡的連結
      .map((e) => ({ what: e.getAttribute('aria-label') ?? e.textContent ?? e.tagName, box: (e.closest('.ticket-name a') ? e.closest('.ticket')! : e).getBoundingClientRect() })) // 車票整張都能點
      .filter(({ box }) => box.height < 43.5 || box.width < 43.5)
      .map(({ what, box }) => `${what} ${Math.round(box.width)}×${Math.round(box.height)}`),
  )
  expect(small, '按鈕至少 44px').toEqual([])
}

/** 打開「新增行程」，填好地點名稱，到選位置那一步 */
export async function askPlace(page: Page, name: string) {
  await page.getByRole('button', { name: '新增行程' }).click()
  const form = page.getByRole('dialog', { name: '新增行程' })
  await form.getByLabel('名稱').fill(name)
  await form.getByRole('button', { name: '下一步：選位置' }).click()
  return page.getByRole('dialog', { name: `要加哪一個「${name}」？` })
}

/** 加地點，不選位置 */
export async function addStops(page: Page, ...names: string[]) {
  for (const name of names) {
    await (await askPlace(page, name)).getByRole('button', { name: '只加名稱' }).click()
    await expect(card(page, name)).toBeVisible()
  }
}

/** 某個地點的卡片 */
export const card = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })
export const openCard = (page: Page, name: string) => card(page, name).getByRole('button', { name: /詳細/ }).click()
/** 打開卡片裡的「更多」 */
export const openMore = (box: Locator) => box.getByRole('button', { name: '更多' }).click()
export const order = (page: Page) => page.getByTestId('stop-name').allTextContents()

/** 加地點，選清單的第一個 */
export async function pickStops(page: Page, ...names: string[]) {
  for (const name of names) {
    const box = await askPlace(page, name)
    await box.getByRole('list', { name: '搜尋結果' }).getByRole('button').first().click({ timeout: 15_000 })
    await box.getByRole('button', { name: '加入行程' }).click()
    await expect(card(page, name)).toBeVisible()
  }
}

/** 「最近修改」平常收起來 */
export const openChanges = (page: Page) => page.getByRole('button', { name: '最近修改' }).click()

/** 展開當天的標題、城市、主要交通 */
export const openDay = (page: Page) => page.getByRole('button', { name: '當天設定' }).click()

export async function setLeg(page: Page, to: string, minutes: number) {
  await card(page, to).getByRole('button', { name: /分鐘|填入時間/ }).click()
  await card(page, to).getByLabel(/要幾分鐘/).fill(String(minutes))
  await card(page, to).getByLabel(/要幾分鐘/).press('Enter')
}

/** 畫面上看得到的字，和後面的底色分不清楚的（對比不到 4.5） */
export const faint = (p: Page) => p.evaluate(() => {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const rgba = (c: string) => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data] as [number, number, number, number]
  }
  const light = (c: number[]) => c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i]!, 0)
  const bad = new Set<string>()
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement!
    const text = walk.currentNode.textContent!.trim()
    if (!text || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('script, svg, .sr, .leaflet-container, :disabled, .ticket, .hero, .days [aria-current]')) continue
    // 一層一層往下找，半透明的就疊起來
    const layers: number[][] = []
    for (let at: Element | null = el; at; at = at.parentElement) {
      const c = rgba(getComputedStyle(at).backgroundColor)
      if (c[3]) layers.push(c)
      if (c[3] === 255) break
    }
    const back = layers.reverse().reduce((under, c) => under.map((v, i) => v + (c[i]! - v) * (c[3]! / 255)), [255, 255, 255])
    const [a, b] = [light(rgba(getComputedStyle(el).color)), light(back)].sort((x, y) => y - x)
    const ratio = (a! + 0.05) / (b! + 0.05)
    if (ratio < 4.5) bad.add(`${text.slice(0, 16)} ${ratio.toFixed(1)} .${el.className || el.tagName} in .${el.closest('[class]')?.className}`)
  }
  return [...bad]
})

/** 今天出發、下雪、有住宿和票券的一天，每小時的天氣打開 */
export async function snowy(page: Page) {
  const days = Array.from({ length: 16 }, (_, i) => taiwan(i))
  const each = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))
  await page.context().route(/open-meteo\.com/, (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    daily: { time: days, weather_code: each(16, () => 73), temperature_2m_max: each(16, () => 1), temperature_2m_min: each(16, () => -7), precipitation_probability_max: each(16, () => 80), snowfall_sum: each(16, () => 12.4) },
    hourly: { time: days.flatMap((d) => each(24, (h) => `${d}T${String(h).padStart(2, '0')}:00`)), weather_code: each(384, () => 73), temperature_2m: each(384, (i) => (i % 24) - 14), precipitation_probability: each(384, () => 60), snowfall: each(384, () => 1.2) },
  } }))
  await makeTrip(page, { start: taiwan(0), end: taiwan(3) })
  await page.getByRole('button', { name: '當天設定' }).click()
  await page.getByLabel('城市').fill('台南')
  await page.getByLabel('城市').blur()
  await page.getByRole('button', { name: '當天設定' }).click()
  await addStops(page, '安平古堡')
  await page.getByRole('button', { name: '新增行程' }).click()
  const form = page.getByRole('dialog', { name: '新增行程' })
  await form.getByText('票券', { exact: true }).click()
  await form.getByLabel('名稱').fill('纜車票')
  await form.getByRole('button', { name: '加入' }).click()
  await page.getByRole('button', { name: '新增住宿' }).click()
  await page.getByLabel('飯店名稱').fill('雪山飯店')
  await page.getByLabel('付款').selectOption('還沒付款')
  await page.getByRole('button', { name: '下一步：選位置' }).click()
  await page.getByRole('button', { name: '只加名稱' }).click()
  await page.getByRole('region', { name: '住宿', exact: true }).getByRole('button', { name: /看詳細/ }).click()
  await page.getByRole('button', { name: '每小時' }).click()
  await settled(page)
}
