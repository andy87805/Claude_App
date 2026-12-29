import { calendar, type Feed } from '@/lib/ics'

export const dynamic = 'force-dynamic'

const none = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } })

/** 手機的行事曆會自己來讀，沒辦法登入，所以靠網址裡猜不到的代號。?save 是下載成檔案 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params
  if (!/^[0-9a-f]{32}$/.test(token)) return none(404)
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/calendar_feed`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json' },
      body: JSON.stringify({ p_token: token }),
    })
    if (!res.ok) return none(502)
    const feed = (await res.json()) as Feed | null
    if (!feed) return none(404)
    return new Response(calendar(feed), {
      headers: {
        'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex',
        ...(new URL(request.url).searchParams.has('save') && { 'content-disposition': `attachment; filename="trip.ics"; filename*=UTF-8''${encodeURIComponent(feed.name)}.ics` }),
      },
    })
  } catch {
    return none(502)
  }
}
