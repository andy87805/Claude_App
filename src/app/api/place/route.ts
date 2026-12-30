import { findMapsLink, isShortLink, type PlaceAnswer, readMapsUrl } from '@/lib/mapsLink'

export const dynamic = 'force-dynamic'

const reply = (answer: PlaceAnswer) => Response.json(answer, { headers: { 'cache-control': 'no-store' } })
const MAX_HOPS = 3

/** Google 地圖的短連結（手機分享的）是哪個地點。瀏覽器看不到短連結轉去哪裡，所以由伺服器看；只看轉址，不讀 Google 的網頁 */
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
    let link = findMapsLink(String(text ?? ''))
    for (let hop = 0; link && isShortLink(new URL(link)) && hop < MAX_HOPS; hop++) {
      const res = await fetch(link, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8000) })
      link = findMapsLink(res.headers.get('location') ?? '')
    }
    const place = link && readMapsUrl(new URL(link))
    return reply(place ? { ok: true, place } : { ok: false, why: 'none' })
  } catch {
    return reply({ ok: false, why: 'failed' })
  }
}
