import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
import { POST as remind } from '@/app/api/remind/route'
import { newPushKeys, type Device } from '@/lib/push'
import { call, openDb } from './open'

const b64 = (b: Buffer) => b.toString('base64url')
let db: PGlite
let token: string
let secret: string
let answer = 201
const sent: { url: string; headers: Headers; body: Buffer }[] = []

/** 假的手機：有自己的金鑰，可以像真的手機一樣解開通知 */
function phone(name: string) {
  const ecdh = createECDH('prime256v1')
  const mine = ecdh.generateKeys()
  const auth = randomBytes(16)
  const device: Device = { endpoint: `https://push.test/${name}`, keys: { p256dh: b64(mine), auth: b64(auth) } }
  return {
    device,
    read(body: Buffer) { // RFC 8291
      const salt = body.subarray(0, 16)
      const theirs = body.subarray(21, 21 + body[20])
      const hkdf = (key: Buffer, s: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync('sha256', key, s, info, n))
      const ikm = hkdf(ecdh.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), mine, theirs]), 32)
      const data = body.subarray(21 + body[20])
      const open = createDecipheriv('aes-128-gcm', hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))
      open.setAuthTag(data.subarray(-16))
      return JSON.parse(Buffer.concat([open.update(data.subarray(0, -16)), open.final()]).toString().replace(/\x02\0*$/, ''))
    },
  }
}
const a = phone('a')
const save = (o: object = {}) => call(db, 'save_event', {
  token, event_id: null, event: { title: '看牙醫', start_date: '2027-01-11', end_date: '2027-01-11', start_time: '15:00', end_time: '16:00', category: 'life', note: '私人備註', repeat: null, repeat_until: null, remind: 30, ...o },
})
const register = (d: Device, t = token) => call(db, 'save_device', { token: t, endpoint: d.endpoint, ...d.keys, site: 'https://site.test' })
const ring = async (time: string, key = secret) => {
  vi.setSystemTime(new Date(`2027-01-11T${time}:00+08:00`))
  const res = await remind(new Request('https://site.test/api/remind', { method: 'POST', headers: { authorization: `Bearer ${key}` } }))
  return res.status === 200 ? (await res.json()).sent : res.status
}
const devices = async () => (await call(db, 'reminder_data', { token })).devices.map((d: Device) => d.endpoint)

beforeAll(async () => {
  db = await openDb()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('https://push.test/')) {
      sent.push({ url, headers: new Headers(init.headers), body: Buffer.from(init.body as Uint8Array) })
      return new Response(null, { status: answer })
    }
    try {
      const out = await call(db, url.split('/rpc/')[1], JSON.parse(String(init.body)))
      return out === null ? new Response(null, { status: 204 }) : Response.json(out)
    } catch (e: any) {
      return Response.json({}, { status: Number(/^PT(\d+)$/.exec(e.code)?.[1] ?? 400) })
    }
  })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); return db.close() })
beforeEach(async () => {
  sent.length = 0
  answer = 201
  await db.exec(`truncate private.setup, private.account, private.tokens, private.events, private.todos, private.names, private.push, private.devices, private.reminded, private.prefs; insert into private.setup (code_hash) values (private.hash('開通碼'))`)
  token = (await call(db, 'set_up', { code: '開通碼', password: '測試用的密碼123' })).token
  await call(db, 'push_key', { token, ...newPushKeys() })
  secret = (await db.query<{ secret: string }>('select secret from private.push')).rows[0].secret
  await register(a.device)
})

describe('送出提醒', () => {
  test('時間到送一次，手機解得開，不含備註', async () => {
    await save()
    expect(await ring('14:29')).toBe(0)
    expect(await ring('14:30')).toBe(1)
    expect(await ring('14:31')).toBe(0)
    expect(sent).toHaveLength(1)
    expect(a.read(sent[0].body)).toEqual({ title: '看牙醫', body: '今天 15:00–16:00', day: '2027-01-11', tag: expect.stringContaining('2027-01-11 14:30') })
    expect(sent[0].headers.get('content-encoding')).toBe('aes128gcm')
    expect(sent[0].headers.get('authorization')).toMatch(/^vapid t=.+k=.+/)
  })
  test('每台開啟的裝置都送；改了時間會再提醒', async () => {
    const b = phone('b')
    await register(b.device)
    const { id } = await save()
    expect(await ring('14:30')).toBe(2)
    await call(db, 'save_event', { token, event_id: id, event: { title: '看牙醫', start_date: '2027-01-11', end_date: '2027-01-11', start_time: '16:00', category: 'life', remind: 30 } })
    expect(await ring('15:30')).toBe(2)
  })
  test('提醒事項到時間也送一次，點了會打開提醒事項', async () => {
    const todo = { id: '00000000-0000-4000-8000-000000000001', title: '買牛奶', due_date: '2027-01-11', due_time: '14:30', repeat: null, created_at: '2027-01-01T00:00:00Z', done_at: null }
    await call(db, 'save_todo', { token, todo })
    expect(await ring('14:29')).toBe(0)
    expect(await ring('14:30')).toBe(1)
    expect(await ring('14:31')).toBe(0)
    expect(a.read(sent[0].body)).toMatchObject({ title: '買牛奶', body: '提醒事項・今天 14:30', todo: true })
  })
  test('手機已經取消通知，就從名單拿掉', async () => {
    await save()
    answer = 410
    expect(await ring('14:30')).toBe(0)
    expect(await devices()).toEqual([])
  })
  test('推播服務暫時壞掉時再試一次，不會拿掉裝置', async () => {
    await save()
    answer = 503
    expect(await ring('14:30')).toBe(0)
    expect(sent).toHaveLength(2)
    expect(await devices()).toEqual([a.device.endpoint])
  })
})

describe('提醒的權限', () => {
  test('沒有排程的憑證就不能叫', async () => {
    await save()
    expect(await ring('14:30', 'x')).toBe(401)
    const { key } = await call(db, 'new_key', { token, kind: 'widget' })
    expect(await ring('14:30', key)).toBe(401)
    expect(sent).toEqual([])
  })
  test('排程的憑證不能讀整份行程，也不能新增；設定裡看不到它', async () => {
    await expect(call(db, 'list_events', { token: secret })).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'save_event', { token: secret, event: {}, event_id: null })).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'new_key', { token, kind: 'cron' })).rejects.toThrow()
    expect(await call(db, 'list_keys', { token })).toEqual([])
  })
  test('推播金鑰只產生一次', async () => {
    const first = await call(db, 'push_key', { token, ...newPushKeys() })
    expect(await call(db, 'push_key', { token, ...newPushKeys() })).toBe(first)
  })
  test('登出後，那台裝置不再收到；換密碼後，其他裝置也是', async () => {
    const other = (await call(db, 'sign_in', { password: '測試用的密碼123' })).token
    await register(phone('b').device, other)
    expect(await devices()).toHaveLength(2)
    await call(db, 'change_password', { token, old_password: '測試用的密碼123', new_password: '新的密碼99999' })
    expect(await devices()).toEqual([a.device.endpoint])
    await call(db, 'sign_out', { token })
    expect((await db.query('select * from private.devices')).rows).toEqual([])
  })
  test('只接受加密的推播網址', async () => {
    await expect(register({ ...a.device, endpoint: 'http://push.test/a' })).rejects.toMatchObject({ code: '23514' })
  })
})
