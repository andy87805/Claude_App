import { dayStops } from '@/lib/ops'
import { driveTimes, type TrafficAnswer } from '@/lib/traffic'
import type { Snapshot, Stop } from '@/lib/types'

export const dynamic = 'force-dynamic'

const reply = (answer: TrafficAnswer) => Response.json(answer, { headers: { 'cache-control': 'no-store' } })

/** 查某一天每段開車要多久。只有按了按鈕才會呼叫；金鑰留在伺服器，只有這趟旅程的成員查得到 */
export async function POST(request: Request): Promise<Response> {
  const key = process.env.TOMTOM_KEY
  if (!key) return reply({ ok: false, why: 'off' })
  try {
    const { tripId, dayId } = (await request.json()) as { tripId?: string; dayId?: string }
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
    const day = view.days.find((d) => d.id === dayId)
    if (!day) return reply({ ok: false, why: 'denied' })
    const drives = await driveTimes(day, dayStops(view, day.id), view.legs, view.trip.tz, (from, to, at) => tomtom(key, from, to, at), new Date(), view.members.length)
    return reply({ ok: true, drives })
  } catch {
    return reply({ ok: false, why: 'failed' })
  }
}

/** https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route */
async function tomtom(key: string, from: Stop, to: Stop, departAt: string | null) {
  const query = new URLSearchParams({ key, traffic: 'true', travelMode: 'car', ...(departAt && { departAt }) }) // 沒寫時區就是當地時間
  const res = await fetch(`https://api.tomtom.com/routing/1/calculateRoute/${from.lat},${from.lon}:${to.lat},${to.lon}/json?${query}`, {
    cache: 'no-store', signal: AbortSignal.timeout(8000),
  })
  if (res.status === 400) return null // 兩地之間沒有路，例如離島
  if (!res.ok) throw new Error(`traffic ${res.status}`)
  const { summary } = (await res.json()).routes[0] as { summary: { travelTimeInSeconds: number; trafficDelayInSeconds: number } }
  return { minutes: Math.max(1, Math.ceil(summary.travelTimeInSeconds / 60)), delay: Math.round(summary.trafficDelayInSeconds / 60) }
}
