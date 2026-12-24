import { pageImages } from '@/lib/pageImage'
import type { PageAnswer } from '@/lib/photos'
import { safeGet, safeUrl } from '@/lib/safeGet'

export const dynamic = 'force-dynamic'

const reply = (answer: PageAnswer) => Response.json(answer, { headers: { 'cache-control': 'no-store' } })

/** 從貼上的網頁（訂房網、飯店官網）找出代表照片。瀏覽器不能直接讀別的網站，所以由伺服器讀；只有這趟旅程的成員能用 */
export async function POST(request: Request): Promise<Response> {
  try {
    const { tripId, url: text } = (await request.json()) as { tripId?: string; url?: string }
    const trip = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/get_trip`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json',
        authorization: request.headers.get('authorization') ?? '',
      },
      body: JSON.stringify({ p_trip: tripId }),
    })
    if (!trip.ok) return reply({ ok: false, why: 'denied' })
    const url = safeUrl(String(text ?? ''))
    if (!url) return reply({ ok: false, why: 'bad' })
    // Google 地圖的網頁只給得出地圖，沒有照片
    if (/(^|\.)(goo\.gl|google(\.[a-z]{2,3}){1,2})$/.test(url.hostname)) return reply({ ok: false, why: 'maps' })
    const page = await safeGet(url)
    const by = url.hostname.replace(/^www\./, '')
    const srcs = page.html === null ? [page.url.href] : pageImages(page.html, page.url.href)
    return reply(srcs.length ? { ok: true, photos: srcs.map((src) => ({ src, page: url.href.slice(0, 1000), by, name: by, sure: false })) } : { ok: false, why: 'none' })
  } catch {
    return reply({ ok: false, why: 'failed' })
  }
}
