import { rpc } from '@/lib/server'

export const dynamic = 'force-dynamic'

/** 每天的排程會來叫醒資料庫：免費專案一週沒有人用就會被暫停。不回傳任何行程 */
export async function GET(): Promise<Response> {
  const { status } = await rpc('awake')
  return new Response(null, { status: status === 200 ? 204 : 502, headers: { 'cache-control': 'no-store' } })
}
