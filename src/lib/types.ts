export type Mode = 'drive' | 'transit' | 'walk'

export type Day = { id: string; date: string; title: string; city: string; startMin: number; mode: Mode }

export type Stop = {
  id: string
  dayId: string
  rank: string
  name: string
  placeId: string | null
  stayMin: number
  fixedMin: number | null
  sticker: string
  note: string
  deleted: boolean
}

export type Leg = { fromStop: string; toStop: string; mode: Mode; minutes: number | null }

export type Member = { id: string; name: string; isOwner: boolean; joined: boolean; avatarRev: number }

export type StopPatch = Partial<Pick<Stop, 'name' | 'placeId' | 'stayMin' | 'fixedMin' | 'sticker' | 'note'>>
export type DayPatch = Partial<Pick<Day, 'title' | 'city' | 'startMin' | 'mode'>>

export type Op =
  | { t: 'stop.add'; stop: Omit<Stop, 'deleted'> }
  | { t: 'stop.update'; id: string; patch: StopPatch }
  | { t: 'stop.move'; id: string; dayId: string; rank: string }
  | { t: 'stop.remove'; id: string }
  | { t: 'stop.restore'; id: string }
  | { t: 'day.update'; id: string; patch: DayPatch }
  | { t: 'leg.set'; fromStop: string; toStop: string; mode: Mode; minutes: number | null }

export type Change = {
  id: string
  rev: number
  memberId: string
  /** 已移除的成員不在名單上，但紀錄仍要顯示名字 */
  memberName: string
  at: string
  op: Op
  /** 修改當時的地點或日期名稱 */
  label: string
  /** stop.move 才有意義：只是在同一天換順序 */
  sameDay: boolean
  undone: boolean
  undoOf: string | null
}

export type Trip = { id: string; name: string; startDate: string; endDate: string; tz: string; rev: number }

export type Snapshot = {
  trip: Trip
  me: string
  days: Day[]
  stops: Stop[]
  legs: Leg[]
  members: Member[]
  /** 新到舊，最多 50 筆 */
  changes: Change[]
}
