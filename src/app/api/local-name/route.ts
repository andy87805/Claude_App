import { aiReady, askAi } from '@/lib/cloudflare'
import { countryName } from '@/lib/countries'
import { localRules, MAX_PLACE, parseNames } from '@/lib/localName'
import type { Snapshot } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const reply = (names: string[]) => Response.json({ names }, { headers: { 'cache-control': 'no-store' } })

/** 地點在當地叫什麼，只有家人能用。只送出地點名稱和國家；不行就回空的，照原本的方式找 */
export async function POST(request: Request): Promise<Response> {
  if (!aiReady()) return reply([])
  try {
    const { tripId, name } = (await request.json()) as { tripId?: string; name?: unknown }
    const trip = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/get_trip`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json',
        authorization: request.headers.get('authorization') ?? '',
      },
      body: JSON.stringify({ p_trip: tripId }),
    })
    if (!trip.ok) return reply([])
    const view = (await trip.json()) as Snapshot
    if (view.family !== true || typeof name !== 'string' || !name.trim() || name.length > MAX_PLACE) return reply([])
    const { place, country, tz } = view.trip
    const where = [...new Set([country && countryName(country), place])].filter(Boolean).join('，') || tz
    const got = await askAi([{ role: 'system', content: localRules(where) }, { role: 'user', content: name.trim() }], 200, 10_000)
    return reply('text' in got ? parseNames(got.text, name.trim()) : [])
  } catch {
    return reply([])
  }
}
