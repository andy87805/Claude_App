// 送出 private.push_outbox 裡的通知。資料庫有東西要送時才會叫醒它（見 0012_push.sql）。
// 不驗證是誰叫的：叫醒它只會送出本來就該送的，也不回傳任何內容。
import { deliver, type Item, type Keys, newKeys } from './push.ts'

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: () => Promise<Response>): void }

/** 每次最多取這麼多則，取完再取 */
const MOST_ROUNDS = 20

async function rpc<T>(fn: string, args: object = {}): Promise<T> {
  const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default as string
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw new Error(`${fn} ${r.status}`)
  return (r.status === 204 ? null : await r.json()) as T
}

Deno.serve(async () => {
  const keys = (await rpc<Keys | null>('push_keys')) ?? (await rpc<Keys>('push_keys', { p_new: await newKeys() }))
  const count = { sent: 0, gone: 0, failed: 0 }
  for (let round = 0; round < MOST_ROUNDS; round++) {
    const items = await rpc<Item[]>('take_push')
    if (items.length === 0) break
    await Promise.all(items.map(async (item) => {
      const result = await deliver(item, keys).catch(() => 'failed' as const)
      count[result]++
      if (result === 'gone') await rpc('drop_push', { p_endpoint: item.endpoint })
    }))
  }
  console.log(JSON.stringify(count))
  return new Response(null, { status: 204 })
})
