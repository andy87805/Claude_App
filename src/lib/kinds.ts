import type { Timed } from './schedule'
import type { Kind, Stop } from './types'

type Info = {
  id: Kind
  label: string
  placeholder: string
  /** 地點依名稱猜，其他的固定一張 */
  sticker?: string
}

/** 新增行程時可以選的種類。住宿另外有自己的按鈕 */
export const KINDS: Info[] = [
  { id: 'place', label: '行程', placeholder: '例如：上野公園、阿美橫町逛街' },
  { id: 'flight', label: '航班', placeholder: '例如：長榮 BR198 桃園到成田', sticker: 'airport' },
  { id: 'ride', label: '交通', placeholder: '例如：Skyliner 成田到上野', sticker: 'hsr' },
  { id: 'ticket', label: '票券', placeholder: '例如：晴空塔門票 8 張', sticker: 'ticket' },
  { id: 'todo', label: '待辦', placeholder: '例如：換日幣', sticker: 'todo' },
  { id: 'memo', label: '備註', placeholder: '例如：今天穿好走的鞋', sticker: 'memo' },
]

/** 舊版存下來的行程沒有種類 */
export const kindOf = (s: Pick<Stop, 'kind'>): Kind => s.kind ?? 'place'
export const isPlace = (s: Pick<Stop, 'kind'>) => kindOf(s) === 'place'
export const isRide = (s: Pick<Stop, 'kind'>) => s.kind === 'flight' || s.kind === 'ride'
export const isMemo = (s: Pick<Stop, 'kind'>) => s.kind === 'ticket' || s.kind === 'todo' || s.kind === 'memo'

/** 新的一項要插在第幾個：有時間就放在比它晚的前面，沒有就排最後 */
export function slotFor(timed: Timed[], fixedMin: number | null): number {
  const at = fixedMin === null ? -1 : timed.findIndex((t) => t.arrive !== null && t.arrive > fixedMin)
  return at === -1 ? timed.length : at
}
