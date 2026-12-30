import { aiReady, askAi } from '@/lib/cloudflare'
import { MAX_BYTES, MAX_IMAGES, MAX_TEXT, parseReading, type ReadAnswer, rules } from '@/lib/reading'
import type { Snapshot } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const reply = (answer: ReadAnswer) => Response.json(answer, { headers: { 'cache-control': 'no-store' } })

/** 從貼上的文字或照片讀出航班、住宿和行程，只回傳結果，不存也不記錄內容。只有這趟旅程的家人能用，客人不行 */
export async function POST(request: Request): Promise<Response> {
  if (!aiReady()) return reply({ ok: false, why: 'off' })
  try {
    const { tripId, text: pasted, images = [] } = (await request.json()) as { tripId?: string; text?: string; images?: string[] }
    const trip = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/get_trip`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json',
        authorization: request.headers.get('authorization') ?? '',
      },
      body: JSON.stringify({ p_trip: tripId }),
    })
    if (!trip.ok) return reply({ ok: false, why: 'denied' })
    const view = (await trip.json()) as Snapshot
    if (view.family !== true) return reply({ ok: false, why: 'denied' })

    const text = String(pasted ?? '').trim().slice(0, MAX_TEXT)
    const good = Array.isArray(images) && images.length <= MAX_IMAGES && images.every((i) => typeof i === 'string' && i.startsWith('data:image/jpeg;base64,')) && images.join('').length <= MAX_BYTES
    if (!good || (!text && images.length === 0)) return reply({ ok: false, why: 'bad' })

    const got = await askAi([
      { role: 'system', content: rules(view.trip.startDate, view.trip.endDate) },
      { role: 'user', content: [...images.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: text || '請讀出照片裡的資料。' }] },
    ], 6000, 50_000)
    if ('why' in got) return reply({ ok: false, why: got.why })
    const items = parseReading(got.text)
    return reply(items ? { ok: true, items } : { ok: false, why: 'failed' })
  } catch {
    return reply({ ok: false, why: 'failed' })
  }
}
