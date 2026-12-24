export const dynamic = 'force-dynamic'

const headers = { 'cache-control': 'no-store' }

/** 每天的排程會來叫醒資料庫：免費專案一週沒有人用就會被暫停。不讀也不回傳任何行程 */
export async function GET(): Promise<Response> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/awake`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { apikey: key, 'content-type': 'application/json' }, body: '{}',
    })
    return new Response(null, { status: res.ok ? 204 : 502, headers })
  } catch {
    return new Response(null, { status: 502, headers })
  }
}
