import { createServer } from 'node:http'
import { call, openDb } from '../db/open.ts'

/** 在本機假扮 Supabase：把 /rest/v1/rpc/<函式> 轉給記憶體裡的資料庫 */
export async function startBackend(port: number, code: string): Promise<{ close: () => void }> {
  const db = await openDb()
  await db.query('insert into private.setup (code_hash) values (private.hash($1))', [code])
  let queue: Promise<unknown> = Promise.resolve()
  const server = createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) text += chunk
    const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(req.url ?? '')?.[1]
    const reply = (status: number, data?: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)) }
    if (!fn) return reply(404, {})
    const job = queue.then(() => call(db, fn, JSON.parse(text || '{}')))
    queue = job.catch(() => {})
    job.then((data) => (data === null ? reply(204) : reply(200, data)), (e) => reply(Number(/^PT(\d+)$/.exec(e.code)?.[1] ?? 400), { code: e.code }))
  })
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done))
  return { close: () => { server.close(); void db.close() } }
}
