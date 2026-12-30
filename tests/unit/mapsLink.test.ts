import { POST } from '@/app/api/place/route'
import { findMapsLink, placeIdOf, readMapsUrl } from '@/lib/mapsLink'

const FULL = 'https://www.google.com/maps/place/%E7%94%B2%E6%8B%89%E9%BA%B5+%E6%9C%AC%E5%BA%97/@35.6700000,139.7000000,17z/data=!3m1!4b1!4m6!3m5!1s0x60188bbd9009ec09:0x481a93f0d2a409dd!8m2!3d35.6585805!4d139.7454329!16s%2Fg%2F1?entry=tts'
const read = (url: string) => readMapsUrl(new URL(url))
const phone = (q: string) => read(`https://maps.google.com/?q=${encodeURIComponent(q)}&ftid=0x60188bbd9009ec09:0x481a93f0d2a409dd&entry=gps`)

test('從貼上的文字裡找出 Google 地圖連結，其他的不算', () => {
  expect(findMapsLink('甲拉麵\nhttps://maps.app.goo.gl/AbCdEfGhIjKlMnOp7?g_st=ic 好吃')).toBe('https://maps.app.goo.gl/AbCdEfGhIjKlMnOp7?g_st=ic')
  expect(findMapsLink('吃這家https://maps.app.goo.gl/AbCd7，好吃')).toBe('https://maps.app.goo.gl/AbCd7')
  for (const ok of [FULL, 'https://maps.google.com/?q=1,2', 'https://www.google.com.tw/maps/place/x', 'https://google.com/maps?q=x', 'https://goo.gl/maps/abc']) expect(findMapsLink(ok)).toBe(ok)
  for (const no of ['淺草寺', 'https://www.google.com/search?q=maps', 'https://evil.com/maps/place/x', 'https://maps.app.goo.gl.evil.com/a', 'https://notgoogle.com/maps', 'http://10.0.0.1/maps', 'https://goo.gl/abc']) expect(findMapsLink(no)).toBeNull()
})

test('電腦的連結：用地點的座標，不是畫面中心', () => {
  expect(read(FULL)).toEqual({ name: '甲拉麵 本店', where: '', at: { lat: 35.6585805, lon: 139.7454329 }, exact: true, placeId: 'ChIJCewJkL2LGGAR3Qmk0vCTGkg' })
})

test('只有座標的連結（自己放的圖釘）：位置是準的，沒有名稱', () => {
  const pin = { name: '', where: '', at: { lat: 34.4592571, lon: 133.9986858 }, exact: true, placeId: null }
  for (const url of ['https://maps.google.com/?q=34.4592571,133.9986858&entry=gps', 'https://www.google.com/maps/search/34.4592571,+133.9986858?x=1', 'https://www.google.com/maps/search/?api=1&query=34.4592571%2C133.9986858', 'https://www.google.com/maps/place/34%C2%B027\'33.3%22N+133%C2%B059\'55.3%22E/@34.4,133.9,17z/data=!4m4!3m3!8m2!3d34.4592571!4d133.9986858']) expect(read(url)).toEqual(pin)
})

test('手機分享的連結：有名稱、地址和換算出來的大概位置', () => {
  const a = phone('Tenryu-ji, ６８ Sagatenryuji Susukinobabacho, Ukyo Ward, Kyoto, 616-8385, Japan')!
  expect(a).toMatchObject({ name: 'Tenryu-ji', where: '６８ Sagatenryuji Susukinobabacho, Ukyo Ward, Kyoto, 616-8385, Japan', exact: false, placeId: 'ChIJCewJkL2LGGAR3Qmk0vCTGkg' })
  expect(a.at!.lat).toBeCloseTo(35.6587, 3)
  expect(a.at!.lon).toBeCloseTo(139.7454, 3)
})

test('地址寫在前面的，名稱在門牌後面；分不出來就不亂填', () => {
  const name = (q: string) => phone(q)!.name
  expect(name('〒074-1271 北海道深川市音江町広里５９−７ 道の駅 ライスランドふかがわ')).toBe('道の駅 ライスランドふかがわ')
  expect(name('Japan, 〒930-0003 Toyama, Sakuramachi, 1 Chome−1−36 Isshin - Toyama Station (Original Store), 富山地鉄ビル1F')).toBe('Isshin - Toyama Station (Original Store)')
  expect(name('324桃園市平鎮區甲路189號乙小店')).toBe('乙小店')
  expect(name('桃園市中壢區春德路105號 華泰名品城')).toBe('華泰名品城')
  expect(name('〒071-0235 北海道上川郡美瑛町白金白金青い池')).toBe('')
  expect(name('〒111-0032 東京都台東区浅草')).toBe('')
  expect(name('淺草寺')).toBe('淺草寺')
  expect(name('甲麵 大野ビル 二号館 3 Chome-18-10 Shibuya, Tokyo 150-0002')).toBe('甲麵 大野ビル 二号館')
  expect(phone('〒111-0032 東京都台東区浅草')!.where).toBe('〒111-0032 東京都台東区浅草')
})

test('路線、清單、街景和看不懂的連結讀不出地點', () => {
  for (const url of ['https://www.google.com/maps/dir/A/B/data=!3d1.5!4d2.5', 'https://www.google.com/maps/@/data=!3m1!4b1!4m3!11m2!2sVHo!3e3', 'https://www.google.com/maps/contrib/1', 'https://www.google.com/maps/@35.6,139.7,3a,15y/data=!3m7', 'https://www.google.com/maps', 'https://www.google.com/maps/place/x/data=!8m2!3d95.5!4d10.5']) {
    expect(read(url)?.at ?? null, url).toBeNull()
  }
  // 只有名稱的，至少拿來搜尋
  expect(read('https://www.google.com/maps/search/?api=1&query=%E6%B7%BA%E8%8D%89%E5%AF%BA')).toMatchObject({ name: '淺草寺', at: null })
})

test('代碼換算成地點編號；格式不對就沒有', () => {
  expect(placeIdOf('0x60188bbd9009ec09:0x481a93f0d2a409dd')).toBe('ChIJCewJkL2LGGAR3Qmk0vCTGkg')
  expect(placeIdOf('亂寫')).toBeNull()
})

describe('/api/place', () => {
  const ask = async (url: string) => (await POST(new Request('https://x/api/place', { method: 'POST', body: JSON.stringify({ tripId: 't', url }) }))).json()
  let seen: string[]
  const server = (member: boolean, next: Record<string, string>) => vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/rpc/get_trip')) return Response.json({}, { status: member ? 200 : 400 })
    seen.push(url)
    expect(init?.redirect).toBe('manual')
    return new Response(null, next[url] ? { status: 302, headers: { location: next[url]! } } : { status: 404 })
  }))
  beforeEach(() => void (seen = []))
  afterEach(() => vi.unstubAllGlobals())

  test('短連結只看它轉去哪裡，不打開 Google 的網頁', async () => {
    server(true, { 'https://maps.app.goo.gl/abc?g_st=ic': FULL })
    expect(await ask('https://maps.app.goo.gl/abc?g_st=ic')).toMatchObject({ ok: true, place: { name: '甲拉麵 本店', exact: true } })
    expect(seen).toEqual(['https://maps.app.goo.gl/abc?g_st=ic'])
  })

  test('不是成員不查；別的網站不連；轉去別的地方、過期或不是地點都會說', async () => {
    server(false, {})
    expect(await ask('https://maps.app.goo.gl/abc')).toEqual({ ok: false, why: 'denied' })
    server(true, { 'https://maps.app.goo.gl/bad': 'https://10.0.0.1/maps', 'https://maps.app.goo.gl/list': 'https://www.google.com/maps/@/data=!11m2!2sV' })
    expect(await ask('https://evil.com/maps/x')).toEqual({ ok: false, why: 'none' })
    expect(seen).toEqual([])
    expect(await ask('https://maps.app.goo.gl/bad')).toEqual({ ok: false, why: 'none' })
    expect(await ask('https://maps.app.goo.gl/gone')).toEqual({ ok: false, why: 'none' })
    expect(await ask('https://maps.app.goo.gl/list')).toEqual({ ok: false, why: 'none' })
    expect(seen.every((u) => u.startsWith('https://maps.app.goo.gl/'))).toBe(true)
  })
})
