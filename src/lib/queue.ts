import type * as Api from './api'
import { codeOf } from './apiError'
import type { Op, Snapshot } from './types'

/** 還沒送到伺服器的一個操作。每個各存一格，兩個分頁不會互相蓋掉 */
export type Queued = { id: string; op: Op; at: number; label: string }

const PREFIX = 'queue:'
const prefixOf = (tripId: string) => `${PREFIX}${tripId}:`
const keyOf = (tripId: string, id: string) => prefixOf(tripId) + id

export const isQueue = (key: string) => key.startsWith(PREFIX)
export const tripOfQueue = (key: string) => key.split(':')[1]!

let last = 0
/** 每次都比上一次大，同一瞬間改的也分得出先後 */
export const stamp = () => (last = Math.max(Date.now(), last + 1))

export function saveQueued(storage: Storage, tripId: string, { id, op, at, label }: Queued) {
  try {
    storage.setItem(keyOf(tripId, id), JSON.stringify({ op, at, label }))
  } catch {
    // 空間不足：這次開著時還在，只是關掉後會不見
  }
}

export const dropQueued = (storage: Storage, tripId: string, id: string) => storage.removeItem(keyOf(tripId, id))

export function loadQueued(storage: Storage, tripId: string): Queued[] {
  const prefix = prefixOf(tripId)
  return Object.keys(storage)
    .filter((k) => k.startsWith(prefix))
    .flatMap((k) => {
      try {
        return [{ ...(JSON.parse(storage.getItem(k)!) as Omit<Queued, 'id'>), id: k.slice(prefix.length) }]
      } catch {
        storage.removeItem(k)
        return []
      }
    })
    .sort((a, b) => a.at - b.at)
}

export function clearQueued(storage: Storage, tripId: string) {
  for (const { id } of loadQueued(storage, tripId)) dropQueued(storage, tripId, id)
}

/** 送出還留在這支手機裡的修改，不用打開那趟旅程。連不上就留著；回傳沒被接受的是哪幾項 */
export async function sendQueued(storage: Storage, sendOp: typeof Api.sendOp): Promise<string[]> {
  const failed = new Set<string>()
  for (const tripId of new Set(Object.keys(storage).filter(isQueue).map(tripOfQueue))) {
    for (const { id, op, label } of loadQueued(storage, tripId)) {
      try {
        await sendOp(tripId, id, op)
      } catch (e) {
        if (codeOf(e) === 'network') return [...failed]
        failed.add(label)
      }
      dropQueued(storage, tripId, id)
    }
  }
  return [...failed]
}

export const lostText = (labels: string[]) => `沒網路時改的${labels.map((l) => `「${l}」`).join('、')}沒有存到，可能已經被家人刪除了`

/** 沒存到時，讓人知道是哪一項 */
export function labelOf(op: Op, s: Snapshot): string {
  const stop = (id: string) => s.stops.find((x) => x.id === id)?.name
  const found = () => {
    switch (op.t) {
      case 'stop.add': return op.stop.name
      case 'stop.update': case 'stop.move': case 'stop.remove': case 'stop.restore': return stop(op.id)
      case 'day.update': return `第 ${s.days.findIndex((d) => d.id === op.id) + 1} 天的設定`
      case 'leg.set': return `到${stop(op.toStop) ?? '下一站'}的交通`
      case 'trip.update': return '旅程設定'
      case 'pack.add': case 'wish.add': case 'cost.add': case 'cost.edit': return op.name
      case 'pack.set': case 'pack.remove': return s.packs?.find((p) => p.id === op.id)?.name
      case 'cost.remove': return s.costs?.find((c) => c.id === op.id)?.name
      case 'wish.like': case 'wish.remove': return s.wishes?.find((w) => w.id === op.id)?.name
    }
  }
  return found() ?? '一項修改'
}
