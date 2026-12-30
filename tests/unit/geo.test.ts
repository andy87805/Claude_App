import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { distanceKm, findZone, needsLocal, norm, onlyPlace, parseHits, searchAround, searchLocal, searchPlaces, sureHit, unique } from '@/lib/geo'
import { japanese } from '@/lib/japanese'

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

test('只有大概位置時，在那附近幾公里內用名稱找；同名的在前，再照遠近', async () => {
  const spot = { name: '', lat: 22.99, lon: 120.21 }
  answers = [[row('乙麵館', 22.991, 120.211), row('甲麵', 23.01, 120.21), row('甲麵', 22.992, 120.21), row('甲麵', 23.5, 120.21)]]
  expect((await searchAround('甲麵（午餐）', 'Asia/Taipei', spot)).map((h) => [h.name, h.lat])).toEqual([['甲麵', 22.992], ['甲麵', 23.01]])
  expect(asked).toHaveLength(1)
  expect(asked[0]!.searchParams.get('bounded')).toBe('1')
  const [west, north] = asked[0]!.searchParams.get('viewbox')!.split(',').map(Number)
  expect(distanceKm(spot, { lat: north!, lon: 120.21 })).toBeLessThan(9)
  expect(distanceKm(spot, { lat: 22.99, lon: west! })).toBeLessThan(9)
  // 外文名稱和當地名稱對不起來，也照列
  asked = []
  answers = [[], [row('天龍寺', 22.99, 120.212)]]
  expect((await searchAround('Tenryu ji', 'Asia/Tokyo', spot)).map((h) => h.name)).toEqual(['天龍寺'])
  expect(queries()).toEqual(['Tenryu ji', 'Tenryuji'])
})

test('日本的地方用中文寫也找得到：先換成日文寫法再查；唯一同名的可以直接選', async () => {
  answers = [[row('苗場スキー場', 36.79, 138.78, 0.05, '湯澤町, 南魚沼郡, 新潟縣, 日本')], []]
  const hits = await searchPlaces('苗場滑雪場', 'Asia/Tokyo', { name: '', lat: 36.93, lon: 138.81 })
  expect(queries()[0]).toBe('苗場スキー場')
  expect(hits.map((h) => h.name)).toEqual(['苗場スキー場'])
  expect(sureHit(hits, '苗場滑雪場')).toBe(hits[0])
  // 換了寫法還是沒有，再用原本的字查
  asked = []
  answers = []
  await searchPlaces('輕井澤飯店', 'Asia/Tokyo', null)
  expect(queries()).toEqual(['軽井沢ホテル', '輕井澤飯店'])
  // 別的國家不換
  asked = []
  await searchPlaces('墾丁飯店', 'Asia/Taipei', null)
  expect(queries()).toEqual(['墾丁飯店'])
  // 只是名稱像，或同名的有好幾個，要人自己選
  const [a, b] = parseHits([row('小店', 23, 120), row('小店', 25, 121)])
  expect(sureHit([a!, b!], '小店')).toBeUndefined()
  expect(sureHit([a!], '小店本店')).toBeUndefined()
})

test('常見的中文寫法換成日文', () => {
  const pairs = { 上越國際滑雪場: '上越国際スキー場', 輕井澤王子大飯店滑雪場: '軽井沢プリンスホテルスキー場', 輕井澤車站: '軽井沢駅', 上野站: '上野駅', 白絲瀑布: '白糸の滝', 羽田機場: '羽田空港', 伊香保溫泉: '伊香保温泉', 藏王纜車: '蔵王ロープウェイ', 東京晴空塔: '東京スカイツリー', 浅草寺: '浅草寺' }
  for (const [from, to] of Object.entries(pairs)) expect(japanese(from)).toBe(to)
})

test('地圖上寫簡體也算同一個名稱，可以直接選好', async () => {
  const [park, ski] = parseHits([row('鱼尾狮公园', 1.2868, 103.8545), row('龙平滑雪场', 37.64, 128.68)])
  expect(sureHit([park!], '魚尾獅公園')).toBe(park)
  expect(sureHit([ski!], '龍平滑雪場')).toBe(ski)
  // 日文、簡體、繁體寫的都一樣
  expect(new Set(['輕井澤車站', '軽井沢駅', '轻井泽车站'].map(norm)).size).toBe(1)
  expect(new Set(['白絲瀑布', '白糸の滝', '白丝瀑布'].map(norm)).size).toBe(1)
})

test('找到的裡面有沒有像的：沒有才需要翻譯；地址和台灣的地方不用', () => {
  const [wrong, right] = parseHits([row('Ba. Nà Vạc', 20.75, 103.7), row('南山塔纜車', 37.55, 126.98)])
  expect(needsLocal([], '南山塔', 'Asia/Seoul')).toBe(true)
  expect(needsLocal([wrong!], '巴拿山', 'Asia/Ho_Chi_Minh')).toBe(true)
  expect(needsLocal([right!], '南山塔', 'Asia/Seoul')).toBe(false)
  expect(needsLocal([], '某某小店', 'Asia/Taipei')).toBe(false)
  expect(needsLocal([], '中央路105號', 'Asia/Seoul')).toBe(false)
})

test('用當地名稱找：先找附近，再找整個國家，一有就停；只有一個地方才直接選', async () => {
  const tower = row('N首爾塔', 37.551, 126.988, 0.4, '龍山區, 首爾, 韓國')
  answers = [[], [], [tower, row('首爾塔展望台', 37.552, 126.988)]]
  const got = await searchLocal(['남산타워', 'N Seoul Tower'], 'Asia/Seoul', { name: '', lat: 37.5, lon: 127 })
  expect(queries()).toEqual(['남산타워', '남산타워', 'N Seoul Tower'])
  expect(got.hits.map((h) => h.name)).toContain('N首爾塔')
  expect(got).toMatchObject({ by: 'N Seoul Tower' })
  expect(onlyPlace(got.hits)?.name).toBe('N首爾塔')
  expect(onlyPlace([...got.hits, ...parseHits([row('N首爾塔', 35, 129)])])).toBeUndefined()
  answers = []
  expect(await searchLocal(['없음'], 'Asia/Seoul', null)).toEqual({ hits: [], by: '' })
})
