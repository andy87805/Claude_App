import type { Op, Snapshot, Stop } from './types'

/** 某一天還在的行程（不含住宿），順序與資料庫相同（rank 再 id，逐字元比較） */
export function dayStops(s: Snapshot, dayId: string): Stop[] {
  return s.stops
    .filter((x) => x.dayId === dayId && !x.deleted && x.kind !== 'stay')
    .sort((a, b) => (a.rank !== b.rank ? (a.rank < b.rank ? -1 : 1) : a.id < b.id ? -1 : 1))
}

/** 把一個操作套在行程上；不改動傳入的物件，對象不存在時原樣回傳 */
export function applyOp(s: Snapshot, op: Op): Snapshot {
  const alive = (id: string) => s.stops.some((x) => x.id === id && !x.deleted)
  const editStop = (id: string, patch: Partial<Stop>): Snapshot => ({
    ...s,
    stops: s.stops.map((x) => (x.id === id ? { ...x, ...patch } : x)),
  })

  const packs = s.packs ?? []
  const wishes = s.wishes ?? []
  const costs = s.costs ?? []

  switch (op.t) {
    case 'stop.add':
      return s.stops.some((x) => x.id === op.stop.id) ? s : { ...s, ...(op.wish && { wishes: wishes.map((w) => (w.id === op.wish ? { ...w, stopId: op.stop.id } : w)) }), stops: [...s.stops, { stamped: false, lat: null, lon: null, pinned: false, photo: null, kind: 'place', stay: null, flight: null, ...op.stop, ...op.at, deleted: false }] }
    case 'stop.update': {
      if (!alive(op.id)) return s
      // 改了名字就是別的地方，位置要重新找
      const renamed = op.patch.name !== undefined && op.patch.name !== s.stops.find((x) => x.id === op.id)!.name
      return editStop(op.id, renamed ? { ...op.patch, lat: null, lon: null, pinned: false } : op.patch)
    }
    case 'stop.move':
      return alive(op.id) ? editStop(op.id, { dayId: op.dayId, rank: op.rank }) : s
    case 'stop.remove':
      return alive(op.id) ? editStop(op.id, { deleted: true }) : s
    case 'stop.restore':
      return editStop(op.id, { deleted: false })
    case 'day.update':
      return { ...s, days: s.days.map((d) => (d.id === op.id ? { ...d, ...op.patch } : d)) }
    case 'leg.set': {
      if (!alive(op.fromStop) || !alive(op.toStop)) return s
      const { t: _, ...leg } = op
      return { ...s, legs: [...s.legs.filter((l) => l.fromStop !== op.fromStop || l.toStop !== op.toStop), leg] }
    }
    case 'trip.update':
      return { ...s, trip: { ...s.trip, ...op.patch } }
    case 'pack.add':
      return packs.some((p) => p.id === op.id) ? s : { ...s, packs: [...packs, { id: op.id, memberId: s.me, name: op.name, done: false }] }
    case 'pack.set':
      return { ...s, packs: packs.map((p) => (p.id === op.id ? { ...p, done: op.done } : p)) }
    case 'pack.remove':
      return { ...s, packs: packs.filter((p) => p.id !== op.id) }
    case 'wish.add':
      return wishes.some((w) => w.id === op.id) ? s : { ...s, wishes: [...wishes, { id: op.id, name: op.name, memberId: s.me, lat: null, lon: null, pinned: false, stopId: null, likes: [s.me], ...op.at }] }
    case 'wish.like':
      return { ...s, wishes: wishes.map((w) => (w.id === op.id ? { ...w, likes: [...w.likes.filter((m) => m !== s.me), ...(op.on ? [s.me] : [])] } : w)) }
    case 'wish.remove':
      return { ...s, wishes: wishes.filter((w) => w.id !== op.id) }
    case 'cost.add': {
      const { t: _, ...cost } = op
      return costs.some((c) => c.id === op.id) ? s : { ...s, costs: [...costs, { ...cost, memberId: s.me }] }
    }
    case 'cost.edit': {
      const { t: _, ...cost } = op
      return { ...s, costs: costs.map((c) => (c.id === op.id ? { ...c, ...cost } : c)) }
    }
    case 'cost.remove':
      return { ...s, costs: costs.filter((c) => c.id !== op.id) }
  }
}
