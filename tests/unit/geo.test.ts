import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { distanceKm, findZone, parseHits, searchPlaces, unique } from '@/lib/geo'

const TAINAN = { name: '台南', lat: 22.99, lon: 120.21 }
const row = (name: string, lat: number, lon: number, importance = 0.05, address = '中西區, 臺南市, 700, 臺灣') =>
  ({ name, lat: String(lat), lon: String(lon), importance, display_name: `${name}, ${address}` })

let asked: URL[]
let answers: (unknown[] | object | number)[]
// 排隊會跨測試，所以時鐘整個檔案共用
beforeAll(() => void vi.useFakeTimers().setTimerTickMode('nextTimerAsync'))
afterAll(() => void vi.useRealTimers())
beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    asked.push(new URL(url))
    const a = answers.shift() ?? []
    return typeof a === 'number' ? new Response('', { status: a }) : Response.json(a)
  }))
})
afterEach(() => void vi.unstubAllGlobals())
const names = async (name: string, near: typeof TAINAN | null = TAINAN) => (await searchPlaces(name, 'Asia/Taipei', near)).map((h) => h.name)
const queries = () => asked.map((u) => u.searchParams.get('q'))

test('對方暫時出錯會再試一次；還是不行就是失敗，不會說成找不到', async () => {
  answers = [503, [row('安平古堡', 23, 120.16)]]
  expect(await names('安平古堡', null)).toEqual(['安平古堡'])
  answers = [503, 503]
  await expect(names('赤崁樓')).rejects.toThrow('geo 503')
})

test('每次查詢至少隔一秒；括號裡的字不拿去查', async () => {
  const when: number[] = []
  answers = []
  const inner = fetch
  vi.stubGlobal('fetch', (url: string) => (when.push(Date.now()), inner(url)))
  await Promise.all([names('林百貨（集合）', null), names('乙地', null)])
  expect(when[1]! - when[0]!).toBeGreaterThanOrEqual(1000)
  expect(queries()).toEqual(['林百貨', '乙地'])
})

test('有空格的連起來再查，不列不相干的；同名的排前面', async () => {
  const junk = row('竹科X基地 Park', 24.8, 120.99, 0.4)
  const parts: string[][] = []
  answers = [[junk], [row('Xpark', 25.017, 121.214)], []]
  expect((await searchPlaces('X park', 'Asia/Taipei', TAINAN, (l) => parts.push(l.map((h) => h.name)))).map((h) => h.name)).toEqual(['Xpark'])
  expect(queries()).toEqual(['X park', 'Xpark', 'X park'])
  expect(parts[0]).toEqual(['Xpark'])
  // 多寫了字：只查第一段
  answers = [[], [], [], [], [row('Xpark', 25.017, 121.214)]]
  expect(await names('Xpark 水族館')).toEqual(['Xpark'])
  // 查地址時名稱不會一樣，照列
  answers = [[], [row('105', 25.017, 121.214)]]
  expect(await names('春德路105號')).toEqual(['105'])
  answers = [[row('奇美博物館', 22.934, 120.226, 0.4), row('奇美', 22.99, 120.2, 0.01), row('奇美醫院', 23.02, 120.22)]]
  expect((await names('奇美'))[0]).toBe('奇美')
})

test('同名但不同地方才算分不清楚', () => {
  const [a, near, far] = parseHits([row('度小月', 22.99, 120.2), row('度小月', 22.991, 120.2), row('度小月', 25, 121.5)])
  expect(unique([a!, near!], a!)).toBe(true)
  expect(unique([a!, far!], a!)).toBe(false)
})

test('自己搜尋時，附近的在前，也看得到其他地方的', async () => {
  answers = [[row('小店', 23, 120.2)], [row('小店', 23, 120.2), row('小店', 25, 121, 0.05, '大安區, 臺北市, 106, 臺灣')]]
  expect((await searchPlaces('小店', 'Asia/Taipei', TAINAN)).map((h) => h.where)).toEqual(['臺南市中西區', '臺北市大安區'])
})

test('怪資料不會壞掉；距離大約對', () => {
  expect(parseHits({ error: 'x' })).toEqual([])
  expect(parseHits([{ name: 'x' }, { lat: 'a', lon: 'b' }])).toEqual([])
  expect(distanceKm({ lat: 25.048, lon: 121.517 }, { lat: 22.997, lon: 120.212 })).toBeCloseTo(264, -1)
})

test('城市在哪個時區：看查到的國家；美國這種再用位置查；太冷門的當作沒找到', async () => {
  const city = (code: string, importance: number) => ({ ...row('某城', 42.33, -83.05, importance), address: { country_code: code } })
  answers = [[city('cn', 0.15), city('ro', 0.76)]]
  expect(await findZone('布加勒斯特')).toEqual({ tz: 'Europe/Bucharest', code: 'RO', country: '羅馬尼亞' })
  answers = [[city('us', 0.7)], { timezone: 'America/Detroit' }]
  expect(await findZone('底特律')).toEqual({ tz: 'America/Detroit', code: 'US', country: '美國' })
  answers = [[city('us', 0.7)], 503, 503]
  expect((await findZone('底特律'))?.tz).toBe('America/New_York')
  answers = [[city('cn', 0.15)]]
  expect(await findZone('外婆家')).toBeNull()
})
