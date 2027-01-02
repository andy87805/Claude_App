import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { addDays, diffDays, gridWeeks, nowInTaipei } from '@/lib/dates'
import { brief, expand, type CalEvent } from '@/lib/events'
import { json, rpc } from '@/lib/server'

const MOST = 500

function connector(events: CalEvent[]): McpServer {
  const server = new McpServer({ name: 'weekly-schedule', title: '每週行程', version: '1.0.0' }, { capabilities: { tools: { listChanged: false } } })
  server.registerTool('list_events', {
    title: '看行程',
    description:
      '列出使用者「每週行程」裡某段日期的行程，重複的行程每一次都會列出來。日期和時間都是台灣時間。' +
      'time 是 null 代表全天；kind 是分類：work 工作、life 生活、sport 運動、other 其他；more 是 true 代表這段日期還有更多，請縮短範圍再查。',
    inputSchema: z.object({
      from: z.iso.date().optional().describe('第一天，YYYY-MM-DD。沒給就從這個月的月曆第一格（週日）開始'),
      to: z.iso.date().optional().describe('最後一天，YYYY-MM-DD。沒給就到 from 之後 100 天，最長一年'),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ from = gridWeeks(nowInTaipei().date)[0], to = addDays(from, 100) }) => {
    const wrong = to < from ? 'to 不能早於 from' : diffDays(from, to) > 366 ? '一次最多查一年' : ''
    if (wrong) return { isError: true, content: [{ type: 'text', text: wrong }] }
    const found = expand(events, from, to)
    return { content: [{ type: 'text', text: JSON.stringify({ events: found.slice(0, MOST).map(brief), more: found.length > MOST }) }] }
  })
  return server
}

/** 給 Claude 的連接器（MCP），只能看行程。每次請求都先用金鑰把行程讀出來，金鑰不對就連不上 */
export async function POST(req: Request): Promise<Response> {
  const key = (req.headers.get('authorization') ?? req.headers.get('x-api-key') ?? '').replace(/^Bearer\s+/i, '').trim()
  const { status, data } = await rpc<CalEvent[]>('list_events', { token: key })
  if (status === 401) return Response.json({ error: 401 }, { status, headers: { 'www-authenticate': 'Bearer' } })
  if (status !== 200 || !data) return json({ error: status }, 502)
  return createMcpHandler(() => connector(data)).fetch(req)
}
