import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { PGlite } from '@electric-sql/pglite'
import { GET as widgetRoute } from '@/app/api/widget/route'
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
  await db.exec(`truncate private.setup, private.account, private.tokens, private.events, private.push, private.devices, private.reminded; insert into private.setup (code_hash) values (private.hash('開通碼'))`)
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
  test.each(['auto', 'legacy'] as const)('新舊兩種協定都只提供一個唯讀的工具（%s）', async (mode) => {
    const client = await connect(mode)
    expect(client.getNegotiatedProtocolVersion()).toBe({ auto: '2026-07-28', legacy: '2025-11-25' }[mode])
    expect(client.getServerCapabilities()).toEqual({ tools: { listChanged: false } })
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name)).toEqual(['list_events'])
    expect(tools[0].annotations).toMatchObject({ readOnlyHint: true })
  })
  test('沒給日期時，從這個月的月曆開始列，重複的每次都列，備註不送出', async () => {
    await save({ title: '部門週會', start_time: '09:30', end_time: '10:30', category: 'work', repeat: 'week', note: '私人備註' })
    await save({ title: '明年的事', start_date: addDays(today, 300), end_date: addDays(today, 300) })
    const { events, more } = await list(await connect('auto'))
    expect(more).toBe(false)
    expect(events[0]).toEqual({ title: '部門週會', start: today, end: today, time: '09:30', until: '10:30', kind: 'work' })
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
  test('Claude 的金鑰不能新增行程', async () => {
    await expect(call(db, 'save_event', { token: key, event: {}, event_id: null })).rejects.toMatchObject({ code: 'PT401' })
  })
})
