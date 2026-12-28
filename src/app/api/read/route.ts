import { MAX_BYTES, MAX_IMAGES, MAX_TEXT, parseReading, type ReadAnswer, rules } from '@/lib/reading'
import type { Snapshot } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const MODEL = '@cf/google/gemma-4-26b-a4b-it'
const reply = (answer: ReadAnswer) => Response.json(answer, { headers: { 'cache-control': 'no-store' } })

/** 從貼上的文字或照片讀出航班、住宿和行程，只回傳結果，不存也不記錄內容。只有這趟旅程的家人能用，客人不行 */
export async function POST(request: Request): Promise<Response> {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_AI_TOKEN: token } = process.env
  if (!account || !token) return reply({ ok: false, why: 'off' })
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

    const body = JSON.stringify({
      model: MODEL, temperature: 0, max_completion_tokens: 6000,
      response_format: { type: 'json_object' }, chat_template_kwargs: { enable_thinking: false },
      messages: [
        { role: 'system', content: rules(view.trip.startDate, view.trip.endDate) },
        { role: 'user', content: [...images.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: text || '請讀出照片裡的資料。' }] },
      ],
    })
    const read = async () => {
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(50_000), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body,
      })
      return { ok: res.ok, status: res.status, text: await res.text() }
    }
    // 那邊偶爾會卡住不回應，再問一次通常就好
    const res = await read().catch(read)
    // 免費額度用完是 3036；3040 是那邊太忙，等一下就好
    if (!res.ok) return reply({ ok: false, why: res.status === 429 && /3036|daily free/.test(res.text) ? 'quota' : 'failed' })
    const { choices } = JSON.parse(res.text) as { choices?: { message?: { content?: string } }[] }
    const items = parseReading(choices?.[0]?.message?.content ?? '')
    return reply(items ? { ok: true, items } : { ok: false, why: 'failed' })
  } catch {
    return reply({ ok: false, why: 'failed' })
  }
}
