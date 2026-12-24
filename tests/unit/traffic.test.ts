import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { POST } from '@/app/api/traffic/route'
import { driveTimes, localTime } from '@/lib/traffic'
import type { Leg } from '@/lib/types'
import { day, snapshot, stop } from './fixtures'

const at = { lat: 23, lon: 120.2 }
const three = [stop('a', 'a0', at), stop('b', 'a1', at), stop('c', 'a2', at)]
const BEFORE = new Date('2027-02-01T00:00:00Z')

async function times(options: { stops?: typeof three; legs?: Leg[]; now?: Date; mode?: 'drive' | 'transit' } = {}) {
  const asked: (string | null)[] = []
  const drives = await driveTimes(day('d1', { mode: options.mode ?? 'drive' }), options.stops ?? three, options.legs ?? [], 'Asia/Taipei', async (_a, _b, depart) => {
    asked.push(depart)
    return { minutes: 30, delay: 5 }
  }, options.now ?? BEFORE)
  return { asked, drives }
}

test('用預定的出發時間查，下一段接著剛查到的時間算', async () => {
  const { asked, drives } = await times()
  // 09:00 到 a，待 60 分；開 30 分；再待 60 分
  expect(asked).toEqual(['2027-02-10T10:00:00', '2027-02-10T11:30:00'])
  expect(drives).toEqual([
    { from: 'a', to: 'b', minutes: 30, delay: 5, at: '10:00' },
    { from: 'b', to: 'c', minutes: 30, delay: 5, at: '11:30' },
  ])
})

test('出發時間已經過了，就用現在的路況', async () => {
  // 台灣 2 月 10 日 10:30
  const { asked, drives } = await times({ now: new Date('2027-02-10T02:30:00Z') })
  expect(asked).toEqual([null, '2027-02-10T11:30:00'])
  expect(drives.map((d) => d.at)).toEqual([null, '11:30'])
})

test('只查開車的路段；不知道位置的跳過', async () => {
  expect((await times({ mode: 'transit' })).asked).toEqual([])
  expect((await times({ legs: [{ fromStop: 'a', toStop: 'b', mode: 'walk', minutes: 10 }] })).drives.map((d) => d.from)).toEqual(['b'])
  expect((await times({ stops: [three[0]!, stop('b', 'a1'), three[2]!] })).drives).toEqual([])
})

test('過了半夜是隔天', () => {
  expect([localTime('2027-02-28', 570), localTime('2027-02-28', 1500)]).toEqual(['2027-02-28T09:30:00', '2027-03-01T01:00:00'])
})

const ask = async () => (await POST(new Request('http://x/api/traffic', { method: 'POST', headers: { authorization: 'Bearer me' }, body: JSON.stringify({ tripId: 't', dayId: 'd1' }) }))).json()
const view = snapshot({ stops: three.slice(0, 2), legs: [] })
const route = { routes: [{ summary: { travelTimeInSeconds: 1141, trafficDelayInSeconds: 250 } }] }
function upstream(trip: Response, tomtom: Response = Response.json(route)) {
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (urls.push(url), url.includes('tomtom') ? tomtom : trip)))
  return urls
}
beforeEach(() => vi.stubEnv('TOMTOM_KEY', 'k'))
afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()))

test('成員查得到，不滿一分鐘算一分鐘', async () => {
  const urls = upstream(Response.json(view))
  expect(await ask()).toMatchObject({ ok: true, drives: [{ from: 'a', to: 'b', minutes: 20, delay: 4 }] })
  expect(urls[1]).toContain('/calculateRoute/23,120.2:23,120.2/json?key=k&traffic=true')
})

test('不是成員、還沒設定金鑰時，不會去查路況', async () => {
  const denied = upstream(Response.json({ message: 'not_member' }, { status: 400 }))
  expect(await ask()).toEqual({ ok: false, why: 'denied' })
  expect(denied).toHaveLength(1)
  vi.stubEnv('TOMTOM_KEY', '')
  const off = upstream(Response.json(view))
  expect(await ask()).toEqual({ ok: false, why: 'off' })
  expect(off).toHaveLength(0)
})

test('兩地之間沒有路就說查不到；額度用完或壞掉是失敗', async () => {
  upstream(Response.json(view), Response.json({}, { status: 400 }))
  expect(await ask()).toMatchObject({ ok: true, drives: [{ minutes: null }] })
  upstream(Response.json(view), Response.json({}, { status: 429 }))
  expect(await ask()).toEqual({ ok: false, why: 'failed' })
})
