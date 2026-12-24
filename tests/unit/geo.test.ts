// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { distanceKm, findPlace, parseHits, searchPlaces } from '@/lib/geo'

const TAINAN = { name: '台南', lat: 22.99, lon: 120.21 }
const row = (name: string, lat: number, lon: number, importance = 0.05, address = '中西區, 臺南市, 700, 臺灣') =>
  ({ name, lat: String(lat), lon: String(lon), importance, display_name: `${name}, ${address}` })

let asked: URL[]
let answers: (unknown[] | number)[]
// 排隊會跨測試，所以時鐘整個檔案共用
beforeAll(() => void vi.useFakeTimers().setTimerTickMode('nextTimerAsync'))
afterAll(() => void vi.useRealTimers())
beforeEach(() => {
  localStorage.clear()
  asked = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    asked.push(new URL(url))
    const a = answers.shift() ?? []
    return typeof a === 'number' ? new Response('', { status: a }) : Response.json(a)
  }))
})
afterEach(() => void vi.unstubAllGlobals())
const find = async (name: string, near: typeof TAINAN | null = TAINAN) => {
  const spot = await findPlace(name, 'Asia/Taipei', near)
  return spot && [spot.lat, spot.lon]
}

test('同名的挑離城市近的；明顯有名的優先', async () => {
  answers = [[row('神農街', 22.65, 120.42), row('神農街', 22.9978, 120.196)]]
  expect(await find('神農街')).toEqual([22.9978, 120.196])
  answers = [[row('奇美', 22.99, 120.2, 0.01), row('奇美博物館', 22.934, 120.226, 0.4)]]
  expect(await find('奇美')).toEqual([22.934, 120.226])
})

test('附近沒有時查全國，夠有名才相信', async () => {
  answers = [[], [row('台北車站', 25.048, 121.517, 0.5)]]
  expect(await find('台北車站')).toEqual([25.048, 121.517])
  expect([asked[0]!.searchParams.get('bounded'), asked[1]!.searchParams.get('countrycodes')]).toEqual(['1', 'tw'])
  answers = [[], [row('外婆家', 25, 121, 0.05)]]
  expect(await find('外婆家')).toBeNull()
})

test('不知道城市時，只有一個答案才相信', async () => {
  answers = [[row('度小月', 25, 121), row('度小月', 23, 120)]]
  expect(await find('度小月', null)).toBeNull()
  answers = [[row('四草綠色隧道', 23.02, 120.13)]]
  expect(await find('四草綠色隧道', null)).toEqual([23.02, 120.13])
})

test('同一個地方只查一次；查不到的一天後才再查；括號裡的字不拿去查', async () => {
  answers = [[row('林百貨', 22.99, 120.2)]]
  await Promise.all([find('林百貨（集合）'), find('林百貨（集合）')])
  await find('林百貨（集合）')
  expect(asked.map((u) => u.searchParams.get('q'))).toEqual(['林百貨'])
  answers = [[], [], [], []]
  await find('不存在')
  await find('不存在')
  expect(asked).toHaveLength(3)
  vi.setSystemTime(Date.now() + 25 * 3600_000)
  await find('不存在')
  expect(asked).toHaveLength(5)
})

test('對方暫時出錯會再試一次；還是不行就是失敗，不會記成找不到', async () => {
  answers = [503, [row('安平古堡', 23, 120.16)]]
  expect(await find('安平古堡')).toEqual([23, 120.16])
  answers = [503, 503]
  await expect(find('赤崁樓')).rejects.toThrow('geo 503')
  answers = [[row('赤崁樓', 22.997, 120.2)]]
  expect(await find('赤崁樓')).toEqual([22.997, 120.2])
})

test('每次查詢至少隔一秒', async () => {
  answers = [[row('甲', 23, 120.2)], [row('乙', 23, 120.2)]]
  const when: number[] = []
  const inner = fetch
  vi.stubGlobal('fetch', (url: string) => (when.push(Date.now()), inner(url)))
  await Promise.all([find('甲地'), find('乙地')])
  expect(when[1]! - when[0]!).toBeGreaterThanOrEqual(1000)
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
