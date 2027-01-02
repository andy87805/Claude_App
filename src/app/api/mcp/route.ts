import { after } from 'next/server'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { addDays, diffDays, firstOn, gridWeeks, nowInTaipei } from '@/lib/dates'
import { brief, clashes, expand, type CalEvent, type Draft } from '@/lib/events'
import { allHolidays } from '@/lib/holidays'
import { giveNames, unnamed, type Names } from '@/lib/naming'
import { kinds, readPrefs, type Prefs } from '@/lib/prefs'
import { json, rpc } from '@/lib/server'
import { sortTodos, tick, type Todo } from '@/lib/todos'
import { sort } from '@/lib/topics'

const MOST = 500
const say = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] })
const wrong = (text: string) => ({ isError: true, content: [{ type: 'text' as const, text }] })

/** 還沒做的提醒事項，照該先做的排 */
function openTodos(todos: Todo[]) {
  const { open } = sortTodos(todos, nowInTaipei().date)
  return { count: open.length, todos: open.slice(0, 200).map((t) => ({ id: t.id, title: t.title, due: t.due_date, time: t.due_time, repeat: t.repeat })) }
}

function connector(token: string, events: CalEvent[], prefs: Prefs, names: Names, todos: Todo[] | null): McpServer {
  const list = prefs.categories.map((c) => `${c.id} ${c.name}`).join('、')
  const server = new McpServer({ name: 'weekly-schedule', title: '每週行程', version: '1.2.0' }, { capabilities: { tools: { listChanged: false } } })
  server.registerTool('list_events', {
    title: '看行程',
    description:
      '列出使用者「每週行程」裡某段日期的行程，重複的行程每一次都會列出來。日期和時間都是台灣時間。' +
      `time 是 null 代表全天；short 是長名稱的幾個短版，只給月曆的小格子用，回答使用者時用 title；kind 是分類：${list}；more 是 true 代表這段日期還有更多，請縮短範圍再查。` +
      'holidays 是這段日期的國定假日；monday 是 true 代表使用者的一週從週一開始；kinds 是每個分類的名稱和 [淺色, 深色] 顏色。',
    inputSchema: z.object({
      from: z.iso.date().optional().describe('第一天，YYYY-MM-DD。沒給就從這個月的月曆第一格（週日）開始'),
      to: z.iso.date().optional().describe('最後一天，YYYY-MM-DD。沒給就到 from 之後 100 天，最長一年'),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ from = gridWeeks(nowInTaipei().date)[0], to = addDays(from, 100) }) => {
    if (to < from) return wrong('to 不能早於 from')
    if (diffDays(from, to) > 366) return wrong('一次最多查一年')
    const found = expand(events, from, to)
    const holidays = Object.fromEntries(Object.entries(await allHolidays()).filter(([d]) => d >= from && d <= to))
    return say({ events: found.slice(0, MOST).map((o) => brief(o, names)), more: found.length > MOST, holidays, monday: prefs.monday, kinds: kinds(prefs) })
  })

  const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  const item = z.object({
    title: z.string().trim().min(1).max(100).describe('簡短的名稱，不用寫日期和時間'),
    start_date: z.iso.date().describe('YYYY-MM-DD'),
    end_date: z.iso.date().optional().describe('不同天才需要給'),
    start_time: time.optional().describe('HH:MM，24 小時制。沒給就是全天'),
    end_time: time.optional(),
    kind: z.enum(prefs.categories.map((c) => c.id) as [string, ...string[]]).optional().describe(`分類：${list}。沒給就照名稱自動選`),
    note: z.string().max(2000).optional().describe('地點、網址、電話、要帶的東西'),
    repeat: z.enum(['day', 'week', 'month', 'year']).optional(),
    repeat_every: z.union([z.literal(1), z.literal(2)]).optional().describe('每週重複時：1 是每週，2 是每兩週'),
    repeat_days: z.array(z.int().min(0).max(6)).min(1).max(7).optional().describe('每週重複時的星期幾，0 是週日'),
    repeat_until: z.iso.date().optional().describe('重複到哪一天，例如學期結束'),
  })
  server.registerTool('add_events', {
    title: '新增行程',
    description:
      `把行程加進使用者的「每週行程」，一次最多 40 個。只在使用者要求新增時使用。今天是 ${nowInTaipei().date}，都用台灣時間。` +
      '從海報、課表或訊息讀出來的日期如果看不清楚或有好幾種可能，先問使用者再新增。每週固定的課用 repeat，不要拆成很多筆。' +
      '回傳 added 是加好的（overlaps 是同時段已經有的行程，請告訴使用者）、same 是本來就有所以沒再加的、failed 是沒加成功的。這裡不能修改或刪除，要請使用者到 App 裡改。',
    inputSchema: z.object({ events: z.array(item).min(1).max(40) }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ events: wanted }) => {
    const out = { added: [] as object[], same: [] as string[], failed: [] as object[] }
    const now = [...events]
    for (const w of wanted) {
      const weekly = w.repeat === 'week'
      const repeat_days = weekly && w.repeat_days ? [...new Set(w.repeat_days)].sort() : null
      const start_date = firstOn(w.start_date, repeat_days)
      const length = w.end_date ? diffDays(w.start_date, w.end_date) : 0
      const overnight = length === 0 && w.start_time && w.end_time && w.end_time < w.start_time ? 1 : 0
      const event: Omit<Draft, 'remind'> = {
        title: w.title, start_date, end_date: addDays(start_date, length + overnight), start_time: w.start_time ?? null, end_time: w.end_time ?? null,
        category: w.kind ?? sort(w.title, prefs.categories, false).category, note: w.note ?? '', repeat: w.repeat ?? null, repeat_every: (weekly && w.repeat_every) || 1, repeat_days, repeat_until: (w.repeat && w.repeat_until) || null, mark: null, since: null,
      }
      // Claude 重試或同一張圖傳兩次，不要變成兩筆
      if (now.some((e) => e.title === event.title && e.start_date === event.start_date && e.start_time === event.start_time && e.repeat === event.repeat)) { out.same.push(event.title); continue }
      const overlaps = clashes(now, { ...event, remind: null }).slice(0, 3).map((o) => brief(o, names))
      const { status, data } = await rpc<CalEvent>('save_event', { token, event, event_id: null }) // 沒送 remind，資料庫會用預設的提醒
      if (status !== 200 || !data) { out.failed.push({ title: event.title, reason: status === 400 ? '日期或時間不合理，例如結束早於開始' : '連不上資料庫，可以再試一次' }); continue }
      now.push(data)
      out.added.push({ title: data.title, start: data.start_date, end: data.end_date, time: data.start_time, until: data.end_time, kind: data.category, repeat: data.repeat, ...(overlaps.length && { overlaps }) })
    }
    const todo = unnamed(now.slice(events.length).map((e) => e.title), names)
    if (todo.length) after(() => giveNames(token, todo))
    return { ...say(out), ...(!out.added.length && !out.same.length && { isError: true }) }
  })

  server.registerTool('list_todos', {
    title: '看提醒事項',
    description: '列出使用者還沒做完的提醒事項，照該先做的排。due 是日期、time 是時間（台灣時間），null 代表沒有；repeat 是多久重複一次；count 是總共幾個。',
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => (todos ? say(openTodos(todos)) : wrong('連不上資料庫，可以再試一次')))
  server.registerTool('set_todo', {
    title: '打勾或取消',
    description: '把一個提醒事項標成完成，或取消完成。重複的會排到下一次。回傳打勾後還沒做完的清單。不能新增、改名稱或刪除，要請使用者到 App 裡改。',
    inputSchema: z.object({ id: z.uuid(), done: z.boolean(), due: z.iso.date().nullable().optional().describe('看到的 due，照 list_todos 給的填') }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ id, done, due }) => {
    if (!todos) return wrong('連不上資料庫，可以再試一次')
    const was = todos.find((t) => t.id === id)
    if (!was) return wrong('找不到這個提醒事項，可能已經刪掉了')
    const next = tick(was, done, due === undefined ? was.due_date : due, nowInTaipei().date, new Date().toISOString())
    if (next !== was && (await rpc('tick_todo', { token, todo_id: id, due_date: next.due_date, done_at: next.done_at })).status !== 200) return wrong('沒有存成功，可以再試一次')
    return say(openTodos(todos.map((t) => (t === was ? next : t))))
  })
  return server
}

/** 給 Claude 的連接器（MCP），可以看和新增行程、看提醒事項和打勾，不能改或刪。每次請求都先用金鑰把行程讀出來，金鑰不對就連不上 */
export async function POST(req: Request): Promise<Response> {
  const token = (req.headers.get('authorization') ?? req.headers.get('x-api-key') ?? '').replace(/^Bearer\s+/i, '').trim()
  const [{ status, data }, prefs, names, todos] = await Promise.all([rpc<CalEvent[]>('list_events', { token }), rpc('get_prefs', { token }), rpc<Names>('get_names', { token }), rpc<Todo[]>('list_todos', { token })])
  if (status === 401) return Response.json({ error: 401 }, { status, headers: { 'www-authenticate': 'Bearer' } })
  if (status !== 200 || !data) return json({ error: status }, 502)
  return createMcpHandler(() => connector(token, data, readPrefs(prefs.data), names.data ?? {}, todos.data)).fetch(req)
}
