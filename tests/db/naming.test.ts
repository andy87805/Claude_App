import type { PGlite } from '@electric-sql/pglite'
import { nowInTaipei } from '@/lib/dates'
import { call, openDb } from './open'

/** after 是回應送出後才做的事。這裡先記下來，等測試要的時候再等它做完 */
const jobs = vi.hoisted(() => [] as Promise<unknown>[])
vi.mock('next/server', () => ({ after: (job: () => Promise<unknown>) => { jobs.push(job()) } }))
let token = ''
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-vercel-oidc-token': 'proof' }), cookies: async () => ({ get: () => ({ value: token }), set() {}, delete() {} }) }))

const LONG = '小朋友學校運動會與家長座談'
const today = nowInTaipei().date
const draft = (title: string, o: object = {}) => ({ title, start_date: today, end_date: today, start_time: null, end_time: null, category: 'life', note: '秘密備註', repeat: null, repeat_until: null, ...o })
let db: PGlite
let asked: { url: string; headers: Record<string, string>; body: any }[]
let answer: () => Response | Promise<Response>
const says = (content: string) => () => new Response(content)
const settle = async () => { while (jobs.length) await jobs.shift() }

beforeAll(async () => { db = await openDb() })
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); return db.close() })
beforeEach(async () => {
  vi.resetModules() // 休息時間記在模組裡，每個測試重新開始
  vi.stubEnv('NAMING_URL', 'https://naming.test')
  asked = []
  answer = says('{"medium":"學校運動會","short":"運動會"}')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === 'https://naming.test') {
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
  expect(asked[0].headers.authorization).toBe('Bearer proof')
  expect(await open()).toMatchObject({ names: { [LONG]: ['學校運動會', '運動會'] }, naming: false })
  await settle()
  expect(asked).toHaveLength(1)
  expect((await widget()).events.find((e: any) => e.title === LONG).short).toEqual(['學校運動會', '運動會'])
})
test('只送名稱，不送日期、備註和別的行程', async () => {
  await save(LONG, { note: '秘密備註' }); await save('看牙醫')
  await open(); await settle()
  expect(asked.map((a) => a.body)).toEqual([{ title: LONG }])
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
test.each([['額度用完', () => new Response('{}', { status: 429 })], ['連不上', () => Promise.reject(new Error('x'))]])('%s：先休息，不影響行程，也不當成問過', async (_, bad) => {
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
test('沒有設定網址就完全不問', async () => {
  vi.stubEnv('NAMING_URL', '')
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
  expect(asked.filter((a) => !a.body.choices)).toHaveLength(1)
  expect((await open()).names).toEqual({ [LONG]: ['學校運動會', '運動會'] })
})
describe('用 Siri 新增時，規則看不出分類就問 AI', () => {
  const siri = async (text: string) => {
    const { key } = await call(db, 'new_key', { token, kind: 'siri' })
    const { POST } = await import('@/app/api/siri/route')
    return (await POST(new Request('https://site.test', { method: 'POST', body: JSON.stringify({ key, text }) }))).text()
  }
  test('放到已經有的分類，只送名稱和分類名稱', async () => {
    answer = says('{"category":"運動"}')
    expect(await siri('明天下午三點練腿')).toMatch(/練腿。分類是運動。$/)
    expect(asked).toHaveLength(1)
    expect(asked[0].headers.authorization).toBe('Bearer proof')
    expect(Object.keys(asked[0].body)).toEqual(['title', 'choices'])
    expect(asked[0].body).toMatchObject({ title: '練腿', choices: ['工作', '生活', '運動', '寵物', '健康', '聚會', '飲食', '旅遊', '娛樂', '學習', '財務', '其他'] })
    expect((await open()).data[0].category).toBe('sport')
  })
  test('沒有適合的就建新的', async () => {
    answer = says('{"category":"娛樂"}')
    expect(await siri('明天玩劇本殺')).toMatch(/新建了「娛樂」分類。$/)
    expect((await open()).data[0].category).toBe('fun')
  })
  test('太長的名稱只送前面 100 個字', async () => {
    await siri(`明天${'整'.repeat(150)}`)
    expect(asked[0].body.title).toBe('整'.repeat(100))
  })
  test('規則看得出來就不問', async () => {
    expect(await siri('明天看牙醫')).toMatch(/新建了「健康」分類。$/)
    expect(asked).toHaveLength(0)
  })
  test.each([
    ['回答不在清單裡', says('{"category":"亂編"}')], ['不是 JSON', says('抱歉')], ['回答其他', says('{"category":"其他"}')],
    ['額度用完', () => new Response(null, { status: 503 })], ['連不上', () => Promise.reject(new Error('整理陽台'))],
  ])('%s：照樣新增，放規則猜的那一類', async (_, bad) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    answer = bad as typeof answer
    expect(await siri('明天整理陽台')).toMatch(/^已新增.*分類是生活。$/)
    expect(await siri('明天那件事')).toMatch(/^已新增.*分類是其他。$/)
    expect((await open()).data).toHaveLength(2)
    expect(JSON.stringify(log.mock.calls)).not.toContain('整理陽台')
    log.mockRestore()
  })
  test('額度用完後先休息，不再問', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    answer = () => new Response(null, { status: 503 })
    await siri('明天整理陽台'); await siri('明天整理房間')
    expect(asked).toHaveLength(1)
    log.mockRestore()
  })
  test('金鑰不對就不問', async () => {
    const { POST } = await import('@/app/api/siri/route')
    expect(await (await POST(new Request('https://site.test', { method: 'POST', body: JSON.stringify({ key: 'x', text: '明天整理陽台' }) }))).text()).toContain('金鑰失效')
    expect(asked).toHaveLength(0)
  })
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
