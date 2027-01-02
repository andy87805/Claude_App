import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { PGlite } from '@electric-sql/pglite'
import { GET as widgetRoute } from '@/app/api/widget/route'
import { GET as feed } from '@/app/api/calendar/[key]/route'
import { POST } from '@/app/api/mcp/route'
import { addDays, nowInTaipei } from '@/lib/dates'
import { call, openDb } from './open'

const SITE = 'https://site.test/api/mcp'
const today = nowInTaipei().date
let db: PGlite
let token: string
let key: string
const save = (o: object) => call(db, 'save_event', {
  token, event_id: null,
  event: { title: '看牙醫', start_date: today, end_date: today, start_time: '15:00', end_time: null, category: 'life', note: '', repeat: null, repeat_until: null, ...o },
})

beforeAll(async () => {
  db = await openDb()
  // 網站伺服器對資料庫的請求，改由記憶體裡的資料庫回答
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    try {
      return Response.json(await call(db, url.split('/rpc/')[1], JSON.parse(String(init.body))))
    } catch (e: any) {
      return Response.json({}, { status: Number(/^PT(\d+)$/.exec(e.code)?.[1] ?? 400) })
    }
  })
})
afterAll(() => { vi.unstubAllGlobals(); return db.close() })
beforeEach(async () => {
  await db.exec(`truncate private.setup, private.account, private.tokens, private.events, private.todos, private.names, private.push, private.devices, private.reminded, private.prefs; insert into private.setup (code_hash) values (private.hash('開通碼'))`)
  token = (await call(db, 'set_up', { code: '開通碼', password: '測試用的密碼123' })).token
  key = (await call(db, 'new_key', { token, kind: 'claude' })).key
})

const request = (headers: Record<string, string>, method = 'tools/list') => new Request(SITE, {
  method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method }),
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
})
/** 用官方的客戶端連線，跟 Claude 走一樣的流程 */
async function connect(versions: 'auto' | 'legacy'): Promise<Client> {
  const client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: versions } })
  await client.connect(new StreamableHTTPClientTransport(new URL(SITE), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
    fetch: async (url, init) => (init?.method === 'POST' ? POST(new Request(url, init)) : new Response(null, { status: 405 })),
  }))
  return client
}
const list = async (client: Client, args = {}) => {
  const r = await client.callTool({ name: 'list_events', arguments: args })
  const text = (r.content as { text: string }[])[0].text
  return r.isError ? { error: text } : JSON.parse(text)
}

describe('Claude 連接器', () => {
  test.each(['auto', 'legacy'] as const)('新舊兩種協定都提供同樣的工具（%s）', async (mode) => {
    const client = await connect(mode)
    expect(client.getNegotiatedProtocolVersion()).toBe({ auto: '2026-07-28', legacy: '2025-11-25' }[mode])
    expect(client.getServerCapabilities()).toEqual({ tools: { listChanged: false } })
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name)).toEqual(['list_events', 'add_events', 'list_todos', 'set_todo'])
    expect(tools.map((t) => t.annotations)).toMatchObject([{ readOnlyHint: true }, { readOnlyHint: false, destructiveHint: false }, { readOnlyHint: true }, { readOnlyHint: false, destructiveHint: false, idempotentHint: true }])
  })
  test('沒給日期時，從這個月的月曆開始列，重複的每次都列，備註不送出', async () => {
    await save({ title: '和設計團隊討論新版首頁', start_time: '09:30', end_time: '10:30', category: 'work', repeat: 'week', note: '私人備註' })
    await save({ title: '明年的事', start_date: addDays(today, 300), end_date: addDays(today, 300) })
    const { events, more } = await list(await connect('auto'))
    expect(more).toBe(false)
    expect(events[0]).toEqual({ title: '和設計團隊討論新版首頁', start: today, end: today, time: '09:30', until: '10:30', kind: 'work', short: ['討論新版首頁', '討論新版', '討論'] })
    expect(events[1].start).toBe(addDays(today, 7))
    expect(JSON.stringify(events)).not.toMatch(/私人備註|明年的事/)
  })
  test('可以指定日期範圍，太長或不合理就說明', async () => {
    const client = await connect('auto')
    const day = addDays(today, 300)
    await save({ title: '明年的事', start_date: day, end_date: day })
    expect((await list(client, { from: day, to: day })).events).toHaveLength(1)
    expect((await list(client, { from: day, to: addDays(day, 400) })).error).toMatch(/一年/)
    expect((await list(client, { from: day, to: today })).error).toMatch(/to/)
  })
  test('行程太多時只給前面的，並說明還有', async () => {
    for (let i = 0; i < 6; i++) await save({ title: `每天${i}`, repeat: 'day' })
    const { events, more } = await list(await connect('auto'))
    expect(events).toHaveLength(500)
    expect(more).toBe(true)
  })
  test('沒有金鑰、金鑰錯誤或用 Siri 的金鑰都連不上', async () => {
    const siri = (await call(db, 'new_key', { token, kind: 'siri' })).key
    for (const headers of [{}, { authorization: 'Bearer x' }, { authorization: `Bearer ${siri}` }]) {
      const res = await POST(request(headers as Record<string, string>))
      expect(res.status).toBe(401)
      expect(res.headers.get('www-authenticate')).toBe('Bearer')
    }
  })
  test.each(['authorization', 'x-api-key'])('金鑰放在 %s 也可以，沒加 Bearer 也可以', async (name) => {
    expect((await POST(request({ [name]: key }))).status).toBe(200)
  })
  test('換 Claude 的金鑰，不影響 Scriptable 的小工具', async () => {
    const widget = (await call(db, 'new_key', { token, kind: 'widget' })).key
    await call(db, 'new_key', { token, kind: 'claude' })
    expect((await POST(request({ 'x-api-key': key }))).status).toBe(401)
    expect((await widgetRoute(new Request('https://site.test', { headers: { authorization: `Bearer ${widget}` } }))).status).toBe(200)
  })
  test('Claude 的金鑰可以新增，不能改也不能刪', async () => {
    const { id } = await save({})
    await expect(call(db, 'save_event', { token: key, event: {}, event_id: id })).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'delete_event', { token: key, event_id: id })).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'skip_event', { token: key, event_id: id, on_date: today, replacement: null })).rejects.toMatchObject({ code: 'PT401' })
  })
})

describe('Claude 新增行程', () => {
  const add = async (...events: object[]) => {
    const r = await (await connect('auto')).callTool({ name: 'add_events', arguments: { events } })
    const text = (r.content as { text: string }[])[0].text
    return r.isError ? { error: text } : JSON.parse(text)
  }
  const day = addDays(today, 10)
  const all = () => call(db, 'list_events', { token })
  test('一次加好幾個，沒給的用預設；跨半夜算隔天', async () => {
    const out = await add({ title: '演唱會', start_date: day, start_time: '19:30', end_time: '22:00', note: '小巨蛋' }, { title: '夜唱', start_date: day, start_time: '23:00', end_time: '02:00', kind: 'life' }, { title: '特休', start_date: day })
    expect(out.added).toHaveLength(3)
    expect(await all()).toMatchObject([{ title: '特休', start_time: null, remind: null }, { title: '演唱會', category: 'life', note: '小巨蛋', remind: 30 }, { title: '夜唱', category: 'life', end_date: addDays(day, 1) }])
  })
  test('同一個再送一次不會變兩筆；時間重疊會說', async () => {
    await add({ title: '演唱會', start_date: day, start_time: '19:30', end_time: '22:00' })
    const out = await add({ title: '演唱會', start_date: day, start_time: '19:30', end_time: '22:00' }, { title: '晚餐', start_date: day, start_time: '20:00' })
    expect(out.same).toEqual(['演唱會'])
    expect(out.added[0].overlaps).toMatchObject([{ title: '演唱會' }])
    expect(await all()).toHaveLength(2)
  })
  test('每週的課，從第一個符合的星期幾開始', async () => {
    const monday = '2027-03-01'
    await add({ title: '日文課', start_date: monday, start_time: '19:00', repeat: 'week', repeat_days: [2, 4], repeat_until: '2027-06-30' })
    expect(await all()).toMatchObject([{ start_date: '2027-03-02', end_date: '2027-03-02', repeat_days: [2, 4], repeat_until: '2027-06-30' }])
  })
  test('不合理的那一個說明原因，其他的照樣加；分類要是有的', async () => {
    const out = await add({ title: '壞的', start_date: day, end_date: today }, { title: '好的', start_date: day })
    expect(out.failed).toMatchObject([{ title: '壞的' }])
    expect(out.added).toMatchObject([{ title: '好的' }])
    expect((await add({ title: 'x', start_date: day, kind: '沒有這類' })).error).toBeTruthy()
  })
  test('看行程時附上假日、分類顏色和週幾開始', async () => {
    await call(db, 'save_prefs', { token, prefs: { categories: [{ id: 'kid', name: '孩子', color: 'pink' }], remind: 30, remind_all_day: null, monday: true, theme: 'white' } })
    const out = await list(await connect('auto'), { from: '2027-02-01', to: '2027-02-28' })
    expect(out).toMatchObject({ monday: true, holidays: { '2027-02-05': '除夕' }, kinds: { kid: { name: '孩子', fill: ['#fbd3e5', '#5c2f47'] } } })
    expect(out.holidays['2027-01-01']).toBeUndefined()
  })
})

describe('提醒事項', () => {
  const ids = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
  const put = (n: number, o: object) => call(db, 'save_todo', { token, todo: { id: ids[n], title: '買牛奶', due_date: null, due_time: null, repeat: null, created_at: `2027-01-0${n + 1}T00:00:00Z`, done_at: null, ...o } })
  const use = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await (await connect('auto')).callTool({ name, arguments: args })
    const text = (r.content as { text: string }[])[0].text
    return r.isError ? { error: text } : JSON.parse(text)
  }
  test('列出沒做完的，打勾後少一個，取消就回來', async () => {
    await put(0, {})
    await put(1, { title: '寄包裹', due_date: today, due_time: '15:00' })
    await put(2, { title: '做完的', done_at: new Date().toISOString() })
    const open = await use('list_todos')
    expect(open).toEqual({ count: 2, todos: [{ id: ids[1], title: '寄包裹', due: today, time: '15:00', repeat: null }, { id: ids[0], title: '買牛奶', due: null, time: null, repeat: null }] })
    expect((await use('set_todo', { id: ids[0], done: true, due: null })).todos).toHaveLength(1)
    expect((await use('set_todo', { id: ids[0], done: false, due: null })).todos).toHaveLength(2)
  })
  test('重複的打勾後到下一次才出現，重送不會多跳一次', async () => {
    await put(0, { due_date: today, repeat: 'week' })
    for (let i = 0; i < 2; i++) expect(await use('set_todo', { id: ids[0], done: true, due: today })).toEqual({ count: 0, todos: [] })
    expect(await call(db, 'list_todos', { token })).toMatchObject([{ due_date: addDays(today, 7) }])
    expect((await use('set_todo', { id: ids[0], done: false, due: today })).todos).toMatchObject([{ due: today }])
  })
  test('已經刪掉的會說明', async () => {
    expect((await use('set_todo', { id: ids[0], done: true, due: null })).error).toMatch(/找不到/)
  })
})

describe('內建行事曆訂閱的網址', () => {
  const open = async (k: string) => feed(new Request('https://site.test'), { params: Promise.resolve({ key: `${k}.ics` }) })
  test('金鑰對才看得到，不含備註；換新網址後舊的失效', async () => {
    await save({ note: '私人備註' })
    const k = (await call(db, 'new_key', { token, kind: 'feed' })).key
    const res = await open(k)
    expect(res.headers.get('content-type')).toMatch(/text\/calendar/)
    const text = await res.text()
    expect(text).toContain('SUMMARY:看牙醫')
    expect(text).not.toContain('私人備註')
    await call(db, 'new_key', { token, kind: 'feed' })
    expect((await open(k)).status).toBe(404)
    expect((await open('x')).status).toBe(404)
  })
  test('這個網址的金鑰不能新增', async () => {
    const k = (await call(db, 'new_key', { token, kind: 'feed' })).key
    await expect(call(db, 'save_event', { token: k, event: {}, event_id: null })).rejects.toMatchObject({ code: 'PT401' })
  })
})
