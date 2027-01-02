import { pickCategory } from '@/lib/naming'
import { readPrefs } from '@/lib/prefs'
import { body, json, rpc, token } from '@/lib/server'

/** 在網頁打行程名稱，規則不確定分類時請 AI 選。data 是分類的 id，問不到是 null */
export async function POST(req: Request): Promise<Response> {
  const { title } = await body(req)
  if (typeof title !== 'string' || !title.trim()) return json({ error: 400 }, 400)
  const { status, data } = await rpc('get_prefs', { token: await token() })
  if (status !== 200) return json({ error: status }, status)
  return json({ data: (await pickCategory(title.trim(), readPrefs(data).categories, false))?.category ?? null })
}
