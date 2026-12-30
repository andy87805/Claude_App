import { dayUrls, legUrl, placeUrl } from '@/lib/gmaps'
import { stop } from './fixtures'

const params = (url: string) => Object.fromEntries(new URL(url).searchParams)
const six = ['一', '二', '三', '四', '五', '六'].map((n) => stop(n, 'a0'))

const FOUND = { lat: 23, lon: 120.5, pinned: true }

test('placeUrl 有地點代碼時帶 query_place_id，名稱含 & 和空白時正確編碼', () => {
  const url = placeUrl(stop('a', 'a0', { name: 'A&B 咖啡 #1' }))
  expect(url.startsWith('https://www.google.com/maps/search/?api=1&query=')).toBe(true)
  expect(params(url)).toEqual({ api: '1', query: 'A&B 咖啡 #1' })
  expect(params(placeUrl(stop('a', 'a0', { placeId: 'ChIJ_x', ...FOUND })))).toEqual({ api: '1', query: '23,120.5', query_place_id: 'ChIJ_x' })
  // 改了名字就不是那一家了：位置清掉後，代碼也不算
  expect(params(placeUrl(stop('乙店', 'a0', { placeId: 'ChIJ_x', lat: null, lon: null, pinned: false })))).toEqual({ api: '1', query: '乙店' })
  expect(params(placeUrl(stop('安平古堡', 'a0')))).toEqual({ api: '1', query: '安平古堡' })
})

test('legUrl 的 travelmode 是 driving、transit、walking', () => {
  const [a, b] = [stop('台南車站', 'a0'), stop('安平古堡', 'a1', { placeId: 'P2', ...FOUND })]
  expect(params(legUrl(a, b, 'drive'))).toEqual({
    api: '1', origin: '台南車站', destination: '23,120.5', destination_place_id: 'P2', travelmode: 'driving',
  })
  expect([legUrl(a, b, 'transit'), legUrl(a, b, 'walk')].map((u) => params(u).travelmode)).toEqual(['transit', 'walking'])
})

test('dayUrls：6 站開車分成 2 條，每條最多 3 個中途點，第 2 條從第 1 條的終點開始', () => {
  const urls = dayUrls(six, 'drive').map(params)
  expect(urls).toEqual([
    { api: '1', origin: '一', destination: '五', waypoints: '二|三|四', travelmode: 'driving' },
    { api: '1', origin: '五', destination: '六', travelmode: 'driving' },
  ])
})

test('dayUrls：中途點都有地點代碼才帶 waypoint_place_ids；名稱裡的 | 不會被當成分隔', () => {
  const p = six.map((s, i) => ({ ...s, ...FOUND, placeId: `P${i}` }))
  expect(params(dayUrls(p.slice(0, 3), 'drive')[0]!)).toMatchObject({ waypoints: '23,120.5', waypoint_place_ids: 'P1' })
  expect(params(dayUrls([p[0]!, six[1]!, p[2]!, p[3]!], 'drive')[0]!).waypoint_place_ids).toBeUndefined()
  expect(params(dayUrls([six[0]!, stop('甲|乙', 'a0'), six[2]!], 'drive')[0]!).waypoints).toBe('甲 乙')
})

test('dayUrls：大眾運輸回傳空陣列；少於 2 站回傳空陣列', () => {
  expect([dayUrls(six, 'transit'), dayUrls(six.slice(0, 1), 'drive'), dayUrls([], 'drive')]).toEqual([[], [], []])
})

test('自己標過位置的用座標，其他用名稱', () => {
  const found = stop('安平古堡', 'a0', { lat: 23, lon: 120.16 })
  expect(new URL(placeUrl(found)).searchParams.get('query')).toBe('安平古堡')
  expect(new URL(placeUrl({ ...found, pinned: true })).searchParams.get('query')).toBe('23,120.16')
  expect(new URL(legUrl({ ...found, pinned: true }, stop('赤崁樓', 'a1'), 'drive')).searchParams.get('origin')).toBe('23,120.16')
})
