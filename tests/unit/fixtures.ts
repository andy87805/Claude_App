import type { Day, Snapshot, Stop } from '@/lib/types'

export const stop = (id: string, rank: string, more: Partial<Stop> = {}): Stop => ({
  id, rank, dayId: 'd1', name: id, placeId: null, stayMin: 60, fixedMin: null, sticker: 'pin', note: '', deleted: false, ...more,
})

export const day = (id: string, more: Partial<Day> = {}): Day => ({
  id, date: '2027-02-10', title: '', city: '', startMin: 540, mode: 'drive', ...more,
})

export const snapshot = (more: Partial<Snapshot> = {}): Snapshot => ({
  trip: { id: 't', name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-11', tz: 'Asia/Taipei', rev: 1 },
  me: 'm1',
  days: [day('d1'), day('d2', { date: '2027-02-11' })],
  stops: [stop('a', 'a0'), stop('b', 'a1'), stop('x', 'a2', { deleted: true })],
  legs: [{ fromStop: 'a', toStop: 'b', mode: 'drive', minutes: 20 }],
  members: [{ id: 'm1', name: '甲', guest: false, face: 'p1', seq: 1, avatarRev: 0 }],
  changes: [],
  ...more,
})
