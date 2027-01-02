import type { PGlite } from '@electric-sql/pglite'
import { nowInTaipei } from '@/lib/dates'
import { call, openDb } from './open'

/** after 是回應送出後才做的事。這裡先記下來，等測試要的時候再等它做完 */
const jobs = vi.hoisted(() => [] as Promise<unknown>[])
vi.mock('next/server', () => ({ after: (job: () => Promise<unknown>) => { jobs.push(job()) } }))
let token = ''
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: token }), set() {}, delete() {} }) }))

const LONG = '小朋友學校運動會與家長座談'
const today = nowInTaipei().date
const draft = (title: string, o: object = {}) => ({ title, start_date: today, end_date: today, start_time: null, end_time: null, category: 'life', note: '秘密備註', repeat: null, repeat_until: null, ...o })
let db: PGlite
let asked: { url: string; headers: Record<string, string>; body: any }[]
let answer: () => Response | Promise<Response>
const says = (content: string) => () => Response.json({ success: true, result: { choices: [{ message: { content } }] } })
const settle = async () => { while (jobs.length) await jobs.shift() }

beforeAll(async () => { db = await openDb() })
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); return db.close() })
beforeEach(async () => {
  vi.resetModules() // 休息時間記在模組裡，每個測試重新開始
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acc')
  vi.stubEnv('CLOUDFLARE_API_TOKEN', 'key')
  asked = []
  answer = says('{"medium":"學校運動會","short":"運動會"}')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('https://api.cloudflare.com/')) {
      asked.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) })
      return answer()
    }
    try { return Response.json(await call(db, url.split('/rpc/')[1], JSON.parse(String(init.body)))) } catch (e: any) { return Response.json({}, { status: Number(/^PT(\d+)$/.exec(e.code)?.[1] ?? 400) }) }
  })
  await db.exec(`truncate private.setup, private.account, private.tokens, private.events, private.names, private.push, private.devices, private.reminded, private.prefs; insert into private.setup (code_hash) values (private.hash('開通碼'))`)
  token = (await call(db, 'set_up', { code: '開通碼', password: '測試用的密碼123' })).token
})
const save = (title: string, o = {}) => call(db, 'save_event', { token, event_id: null, event: draft(title, o) })
const open = async () => (await (await import('@/app/api/events/route')).GET()).json()
const widget = async () => {
  const { key } = await call(db, 'new_key', { token, kind: 'widget' })
  return (await (await import('@/app/api/widget/route')).GET(new Request('https://site.test', { headers: { authorization: `Bearer ${key}` } }))).json()
}

test('打開 App 時把太長的名稱縮短一次，App 和小工具都拿得到', async () => {
  await save(LONG); await save(LONG); await save('看牙醫')
  expect(await open()).toMatchObject({ names: {}, naming: true })
  await settle()
  expect(asked).toHaveLength(1)
  expect(asked[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/google/gemma-4-26b-a4b-it')
  expect(asked[0].headers.authorization).toBe('Bearer key')
  expect(await open()).toMatchObject({ names: { [LONG]: ['學校運動會', '運動會'] }, naming: false })
  await settle()
  expect(asked).toHaveLength(1)
  expect((await widget()).events.find((e: any) => e.title === LONG).short).toEqual(['學校運動會', '運動會'])
})
test('只送名稱，不送日期、備註和別的行程', async () => {
  await save(LONG, { note: '秘密備註' }); await save('看牙醫')
  await open(); await settle()
  const sent = JSON.stringify(asked[0].body)
  expect(sent).toContain(LONG)
  for (const other of ['秘密備註', today]) expect(sent).not.toContain(other)
  expect(asked[0].body.messages.at(-1).content).toBe(LONG)
})
test('回答不合格就記下來，不再問，照舊用規則', async () => {
  answer = says('抱歉')
  await save(LONG)
  await open(); await settle()
  expect(await open()).toMatchObject({ names: { [LONG]: [] }, naming: false })
  await settle()
  expect(asked).toHaveLength(1)
  expect((await widget()).events[0].short[0]).toMatch(/^小朋友/)
})
test.each([['額度用完', () => new Response('{}', { status: 429 })], ['連不上', () => Promise.reject(new Error('x'))], ['不是 JSON', () => new Response('<html>')]])('%s：先休息，不影響行程，也不當成問過', async (_, bad) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  answer = bad as typeof answer
  await save(LONG)
  await open(); await settle()
  expect(await open()).toMatchObject({ names: {}, naming: false, data: [{ title: LONG }] })
  await settle()
  expect(asked).toHaveLength(1)
  expect(JSON.stringify(log.mock.calls)).not.toContain(LONG) // 記錄裡沒有行程內容
  log.mockRestore()
})
test('沒有設定金鑰就完全不問', async () => {
  vi.stubEnv('CLOUDFLARE_API_TOKEN', '')
  await save(LONG)
  expect(await open()).toMatchObject({ naming: false })
  expect(jobs).toHaveLength(0)
  expect(asked).toHaveLength(0)
})
test('用 Siri 新增也會縮短', async () => {
  const { key } = await call(db, 'new_key', { token, kind: 'siri' })
  const { POST } = await import('@/app/api/siri/route')
  const text = await (await POST(new Request('https://site.test', { method: 'POST', body: JSON.stringify({ key, text: `明天下午三點${LONG}` }) }))).text()
  expect(text).toContain('已新增')
  await settle()
  expect(asked).toHaveLength(1)
  expect((await open()).names).toEqual({ [LONG]: ['學校運動會', '運動會'] })
})
test('資料庫：要有登入或金鑰，只收真的有的行程，格式不對就不收，已經有的不蓋掉', async () => {
  await save(LONG)
  const put = (names: unknown, t = token) => call(db, 'save_names', { token: t, names })
  await expect(put({}, 'x')).rejects.toMatchObject({ code: 'PT401' })
  await expect(call(db, 'get_names', { token: 'x' })).rejects.toMatchObject({ code: 'PT401' })
  const siri = (await call(db, 'new_key', { token, kind: 'siri' })).key
  await expect(call(db, 'get_names', { token: siri })).rejects.toMatchObject({ code: 'PT401' }) // Siri 的金鑰不能讀行程
  await put({ 沒有這個行程: ['沒有'], [LONG]: ['運動會'] })
  await put({ [LONG]: ['別的'] })
  expect(await call(db, 'get_names', { token })).toEqual({ [LONG]: ['運動會'] })
  for (const bad of [{ [LONG]: '字串' }, { [LONG]: [1] }, { [LONG]: ['長'.repeat(41)] }, { [LONG]: ['a', 'b', 'c', 'd'] }, []]) await expect(put(bad)).rejects.toThrow()
})
