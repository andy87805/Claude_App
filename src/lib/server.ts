import { cookies } from 'next/headers'

const COOKIE = 'session'
const YEAR = 400 * 86_400 // 瀏覽器允許的最長時間

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** 呼叫資料庫函式。權限由函式自己用憑證檢查 */
export async function rpc<T = unknown>(fn: string, args: object = {}): Promise<{ status: number; data: T | null }> {
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    })
    if (res.ok) return { status: 200, data: res.status === 204 ? null : ((await res.json()) as T) }
    // 401 沒登入、404 找不到、其他 4xx 是資料不合理；資料庫的錯誤內容不往外送
    if (res.status === 401 || res.status === 404) return { status: res.status, data: null }
    console.error(fn, res.status, (await res.json().catch(() => null))?.code) // 只記代碼，錯誤訊息裡會有行程內容
    return { status: res.status < 500 ? 400 : 502, data: null }
  } catch (e) {
    console.error(fn, e)
    return { status: 502, data: null }
  }
}

export const token = async () => (await cookies()).get(COOKIE)?.value ?? ''
export async function remember(value: string): Promise<void> {
  const jar = await cookies()
  if (!value) jar.delete(COOKIE)
  else jar.set(COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: YEAR })
}

/** 用登入的身分呼叫，直接把結果回給網頁 */
export async function asUser(fn: string, args: object = {}): Promise<Response> {
  const { status, data } = await rpc(fn, { ...args, token: await token() })
  return json(status === 200 ? { data } : { error: status }, status)
}

export async function body(req: Request): Promise<Record<string, any>> {
  const b = await req.json().catch(() => null)
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {}
}
