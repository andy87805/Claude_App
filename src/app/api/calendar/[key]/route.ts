import { nowInTaipei } from '@/lib/dates'
import type { CalEvent } from '@/lib/events'
import { toFeed, toIcs } from '@/lib/ics'
import { readPrefs } from '@/lib/prefs'
import { rpc } from '@/lib/server'

/** 內建行事曆訂閱的網址。知道網址的人就看得到，所以不含備註，也可以隨時換新 */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }): Promise<Response> {
  const token = (await params).key.replace(/\.ics$/, '')
  const [{ status, data }, prefs] = await Promise.all([rpc<CalEvent[]>('list_events', { token }), rpc('get_prefs', { token })])
  if (status !== 200 || !data) return new Response(null, { status: status === 401 ? 404 : 502, headers: { 'cache-control': 'no-store' } })
  return new Response(toIcs(toFeed(data, nowInTaipei().date), new Date(), readPrefs(prefs.data).categories), {
    headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' },
  })
}
