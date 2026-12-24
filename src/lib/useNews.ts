import { useEffect, useRef, useState } from 'react'
import type { Change, Op, Snapshot } from './types'

/** 同一個人連續改同一項（例如打字自動存檔）時，算同一則 */
const SAME_MS = 10_000

export type News = { change: Change; again: boolean }

/** 版本 prev 之後，家人最新的一筆修改。自己改的不算 */
export const freshNews = (prev: number, { changes, me }: Snapshot): Change | null =>
  changes.find((c) => c.rev > prev && c.memberId !== me) ?? null

/** 這筆修改跟哪一站有關 */
export function stopOf(op: Op): string | null {
  if (op.t === 'day.update') return null
  if (op.t === 'stop.add') return op.stop.id
  return op.t === 'leg.set' ? op.toStop : op.id
}

/** 家人剛改了什麼。live 之前（剛打開）看到的不算新聞 */
export function useNews(view: Snapshot, live: boolean): News | null {
  const [news, setNews] = useState<News | null>(null)
  const seen = useRef<number | null>(null)
  const last = useRef({ key: '', at: 0 })
  const latest = useRef(view)
  latest.current = view
  const { rev } = view.trip

  useEffect(() => {
    if (!live) return
    const prev = seen.current
    seen.current = rev
    const change = prev === null ? null : freshNews(prev, latest.current)
    if (!change) return
    const key = `${change.memberId} ${change.op.t === 'day.update' ? change.op.id : stopOf(change.op)}`
    const again = last.current.key === key && Date.now() - last.current.at < SAME_MS
    last.current = { key, at: Date.now() }
    setNews({ change, again })
  }, [rev, live])
  return news
}
