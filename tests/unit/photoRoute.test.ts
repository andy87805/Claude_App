import { POST } from '@/app/api/photo/route'
import { isPublic, safeUrl } from '@/lib/safeGet'

const ask = async (url: string) => (await POST(new Request('https://x/api/photo', { method: 'POST', body: JSON.stringify({ tripId: 't', url }) }))).json()
afterEach(() => vi.unstubAllGlobals())

test('只准公開的 https 網址，擋掉內部位址', () => {
  const bad = ['http://hotel.jp', 'https://127.0.0.1/', 'https://0x7f.1/', 'https://2130706433/', 'https://[::1]/', 'https://hotel.jp:8080/', 'https://localhost/', 'https://a@hotel.jp/', 'file:///etc/passwd', '你好']
  expect(bad.filter((u) => safeUrl(u))).toEqual([])
  expect(safeUrl(' https://travel.rakuten.co.jp/HOTEL/1/ ')?.hostname).toBe('travel.rakuten.co.jp')
  const inside = ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.9.9', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '224.0.0.1']
  expect(inside.filter(isPublic)).toEqual([])
  expect(['8.8.8.8', '172.32.0.1', '2404:6800::1'].every(isPublic)).toBe(true)
})

test('不是成員就不抓；Google 地圖和不能用的網址直接說明', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, { status: 400 })))
  expect(await ask('https://hotel.jp/')).toEqual({ ok: false, why: 'denied' })
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
  expect(await ask('https://maps.app.goo.gl/abc')).toEqual({ ok: false, why: 'maps' })
  expect(await ask('https://www.google.com.tw/maps/place/x')).toEqual({ ok: false, why: 'maps' })
  expect(await ask('https://10.0.0.1/')).toEqual({ ok: false, why: 'bad' })
})
