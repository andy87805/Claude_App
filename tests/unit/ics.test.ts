import { GET } from '@/app/api/calendar/[token]/route'
import { calendar, type Feed, zoneOf } from '@/lib/ics'

const feed = (stops: Partial<Feed['stops'][number]>[], more: Partial<Feed> = {}): Feed => ({
  name: '日本行', tz: 'Asia/Tokyo', ...more,
  stops: stops.map((s, i) => ({ id: `s${i}`, name: `第${i}`, kind: 'ride', date: '2027-02-02', fixedMin: null, stayMin: 0, stay: null, flight: null, ...s })),
})
/** 把折行接回來，取出每個行程的欄位 */
const events = (text: string) => text.replaceAll('\r\n ', '').split('BEGIN:VEVENT').slice(1).map((e) => Object.fromEntries(e.trim().split('\r\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)])))
const NOW = new Date('2026-12-29T00:00:00Z')
const read = (f: Feed) => events(calendar(f, NOW))

test('航班：起飛和抵達各用自己的時區；跨夜也對', () => {
  const [go, back, night] = read(feed([
    { kind: 'flight', name: 'BR198 桃園到成田', fixedMin: 530, stayMin: 245, flight: { no: 'BR198', from: '桃園', to: '成田' } },
    { kind: 'flight', name: 'BR197', date: '2027-02-12', fixedMin: 750, stayMin: 185, flight: { no: 'BR197', from: 'NRT', to: 'TPE' } },
    { kind: 'flight', name: 'CI1', fixedMin: 1380, stayMin: 240, flight: { no: 'CI1', from: '台北', to: '東京' } },
  ]))
  expect(go).toMatchObject({ SUMMARY: 'BR198 桃園到成田', DTSTART: '20270202T005000Z', DTEND: '20270202T035500Z', UID: 's0@family-trip', LOCATION: '桃園' })
  expect(back).toMatchObject({ DTSTART: '20270212T033000Z', DTEND: '20270212T073500Z' })
  expect(night).toMatchObject({ DTSTART: '20270202T150000Z', DTEND: '20270202T180000Z' })
})

test('機場的時區：代碼、中文都認得；松山看是不是出發或回家那天；不認得就用旅程的', () => {
  expect(['TPE', 'tsa', '高雄', 'KIX', '仁川', 'BKK', '沒聽過', ''].map((x) => zoneOf(x, 'Asia/Tokyo', false)))
    .toEqual(['Asia/Taipei', 'Asia/Taipei', 'Asia/Taipei', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Bangkok', 'Asia/Tokyo', 'Asia/Tokyo'])
  expect([zoneOf('松山', 'Asia/Tokyo', true), zoneOf('松山', 'Asia/Tokyo', false)]).toEqual(['Asia/Taipei', 'Asia/Tokyo'])
})

test('住宿是整天的行程，到退房那天為止；交通沒寫抵達就當一小時；沒有時間就放整天', () => {
  const [hotel, train, bus, flight] = read(feed([
    { kind: 'stay', name: '假飯店', fixedMin: 900, stay: { nights: 2, outMin: 660, alt: 'ホテル, 本館' } },
    { name: '新幹線', fixedMin: 600, stayMin: 90 },
    { name: '巴士', fixedMin: 600 },
    { kind: 'flight', name: 'CI1', flight: { no: 'CI1', from: '台北', to: '東京' } },
    { name: '沒有時間的車' },
  ]))
  expect(hotel).toMatchObject({ SUMMARY: '住 假飯店', 'DTSTART;VALUE=DATE': '20270202', 'DTEND;VALUE=DATE': '20270204', LOCATION: 'ホテル\\, 本館', DESCRIPTION: '15:00 起入住，2/4 11:00 前退房' })
  expect(train).toMatchObject({ DTSTART: '20270202T010000Z', DTEND: '20270202T023000Z' })
  expect(bus).toMatchObject({ DTSTART: '20270202T010000Z', DTEND: '20270202T020000Z' })
  expect(flight).toMatchObject({ 'DTSTART;VALUE=DATE': '20270202', 'DTEND;VALUE=DATE': '20270203' })
  expect(read(feed([{ name: '沒有時間的車' }]))).toEqual([])
})

test('照格式：每行最多 75 位元組、換行和逗號有處理，名稱放不進別的欄位', () => {
  const text = calendar(feed([{ name: `很長${'的名稱'.repeat(20)}\r\nATTENDEE:x;\\`, fixedMin: 0 }], { name: 'A,B\nX:1' }), NOW)
  expect(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true)
  expect(text).not.toMatch(/\n(?!BEGIN|END|VERSION|PRODID|CALSCALE|METHOD|X-|REFRESH|UID|DTSTAMP|DTSTART|DTEND|SUMMARY|LOCATION|DESCRIPTION| |$)/)
  expect(text.replaceAll('\r\n ', '')).toContain('\\nATTENDEE:x\\;\\\\')
  expect(text).toMatch(/^BEGIN:VCALENDAR\r\n[^]*END:VCALENDAR\r\n$/)
})

const ask = (token: string, query = '') => GET(new Request(`https://x/api/calendar/${token}${query}`), { params: Promise.resolve({ token }) })
const token = 'a'.repeat(32)
afterEach(() => vi.unstubAllGlobals())

test('網址：不對的不去問資料庫；失效的 404；連不上 502，行事曆才不會清空', async () => {
  const asked = vi.fn(async () => Response.json(null))
  vi.stubGlobal('fetch', asked)
  expect((await ask('../x')).status).toBe(404)
  expect(asked).not.toHaveBeenCalled()
  expect((await ask(token)).status).toBe(404)
  vi.stubGlobal('fetch', async () => Response.json({}, { status: 500 }))
  expect((await ask(token)).status).toBe(502)
  vi.stubGlobal('fetch', async () => { throw new TypeError('x') })
  expect((await ask(token)).status).toBe(502)
  vi.stubGlobal('fetch', async () => Response.json(feed([{ fixedMin: 60 }])))
  const good = await ask(token, '?save')
  expect(good.headers.get('content-type')).toBe('text/calendar; charset=utf-8')
  expect(good.headers.get('content-disposition')).toContain('attachment')
  expect(await good.text()).toContain('BEGIN:VEVENT')
  expect((await ask(token)).headers.get('content-disposition')).toBeNull()
})
