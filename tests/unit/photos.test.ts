import { findPhotos } from '@/lib/photos'
import { pageImages } from '@/lib/pageImage'

const wiki = { lat: 23.0016, lon: 120.1606 }
const page = (index: number, title: string, pageimage: string | undefined, at?: { lat: number; lon: number }) =>
  ({ index, title, varianttitles: { 'zh-tw': title }, pageimage, coordinates: at && [at], fullurl: `https://zh.wikipedia.org/wiki/${title}` })
const file = (name: string, artist: string) => ({
  title: `File:${name.replaceAll('_', ' ')}`,
  imageinfo: [{ thumburl: `https://upload.wikimedia.org/960px-${name}`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}`, extmetadata: { Artist: { value: artist }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }],
})

let asked: URL[]
function serve(pages: object[], files: object[], hotels: unknown[] = []) {
  asked = []
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input, 'https://app.tw')
    asked.push(url)
    if (url.pathname === '/tw-hotels.json') return Response.json(hotels)
    return Response.json({ query: { pages: url.searchParams.has('gsrsearch') ? pages : files } })
  }))
}
afterEach(() => vi.unstubAllGlobals())

test('維基百科：同名又在附近的才敢自動放，並附上作者和授權', async () => {
  serve([page(2, '安平', 'B.jpg'), page(1, '安平古堡', 'A_1.jpg', wiki), page(3, '沒圖', undefined)], [file('A_1.jpg', '<a href="x">王 小明</a>'), file('B.jpg', '乙')])
  const found = await findPhotos({ name: '安平古堡（下午）', at: { lat: 23.001, lon: 120.16 }, tz: 'Asia/Taipei', hotel: false })
  expect(found).toEqual([
    { name: '安平古堡', src: 'https://upload.wikimedia.org/960px-A_1.jpg', page: 'https://commons.wikimedia.org/wiki/File:A_1.jpg', by: '王 小明，CC BY-SA 4.0，維基共享資源', sure: true },
    expect.objectContaining({ name: '安平', sure: false }),
  ])
  expect(asked[0]!.searchParams.get('gsrsearch')).toBe('安平古堡')
  expect(asked).toHaveLength(2)
})

test('同名但離很遠，不自動放', async () => {
  serve([page(1, '安平古堡', 'A.jpg', { lat: 25, lon: 121.5 })], [file('A.jpg', '甲')])
  expect((await findPhotos({ name: '安平古堡', at: wiki, tz: 'Asia/Taipei', hotel: false }))[0]!.sure).toBe(false)
})

const HOTELS = [['和逸飯店桃園青埔館', 25.0178, 121.2146, [1, 2]], ['和逸 台南西門館', 22.9873, 120.1977, [3]], ['柴柴屋', 24.6858, 121.7976, [4]]]
test('台灣飯店：用位置分辨是哪一間分館', async () => {
  serve([], [], HOTELS)
  const at = { lat: 22.9871, lon: 120.1975 }
  const found = await findPhotos({ name: '和逸飯店', at, tz: 'Asia/Taipei', hotel: true })
  expect(found[0]).toMatchObject({ name: '和逸 台南西門館', src: 'https://www.taiwanstay.net.tw/TSA/twpic/3.jpg', sure: true })
  expect(found.filter((f) => f.sure)).toHaveLength(1)
  // 沒有位置就不猜，但是列出來讓人選
  const listed = await findPhotos({ name: '和逸飯店', at: null, tz: 'Asia/Taipei', hotel: true })
  expect(listed.map((f) => f.name)).toEqual(['和逸飯店桃園青埔館', '和逸 台南西門館', '和逸飯店桃園青埔館'])
  expect(listed.some((f) => f.sure)).toBe(false)
  expect((await findPhotos({ name: '柴柴屋', at: null, tz: 'Asia/Taipei', hotel: true }))[0]!.sure).toBe(true)
})

test('不是台灣就不查台灣的飯店；日本多查日文的維基百科', async () => {
  serve([], [], HOTELS)
  await findPhotos({ name: '東誠飯店', at: null, tz: 'Asia/Tokyo', hotel: true })
  expect(asked.map((u) => u.hostname)).toEqual(['zh.wikipedia.org', 'ja.wikipedia.org'])
})

test('其中一個來源壞掉，還是列出另一個；全壞才算失敗', async () => {
  serve([], [], HOTELS)
  const ok = fetch
  vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.includes('wikipedia') ? new Response('', { status: 429 }) : ok(u))))
  expect(await findPhotos({ name: '柴柴屋', at: null, tz: 'Asia/Taipei', hotel: true })).toHaveLength(1)
  await expect(findPhotos({ name: '柴柴屋', at: null, tz: 'Asia/Taipei', hotel: false })).rejects.toThrow()
})

test('從網頁找出代表照片：順序、相對網址、符號都處理好，不重複', () => {
  const html = `<meta content="/img/a.jpg?x=1&amp;y=2" property="og:image"><META property='og:image' content='http://cdn.tw/b.jpg'>
    <meta name="twitter:image" content="https://cdn.tw/b.jpg"><meta property="og:image" content="javascript:alert(1)"><meta property="og:image:width" content="5">`
  expect(pageImages(html, 'https://hotel.jp/room/1')).toEqual(['https://hotel.jp/img/a.jpg?x=1&y=2', 'https://cdn.tw/b.jpg'])
  expect(pageImages('<p>沒有</p>', 'https://hotel.jp')).toEqual([])
})
