import { createContext, useContext } from 'react'
import type { UseTrip } from '@/lib/useTrip'
import type { Snapshot } from '@/lib/types'

export type TripContextValue = Omit<UseTrip, 'view'> & {
  view: Snapshot
  /** 連得上伺服器。連不上也能改行程，但查地圖、找照片、改成員、復原要等連上 */
  connected: boolean
  /** 有修改還沒送出的地點、想去的地方、帳目 */
  unsent: Set<string>
  /** 成員編號 → 大頭貼 */
  avatars: Record<string, string>
}

export const TripContext = createContext<TripContextValue | null>(null)

export function useTripContext(): TripContextValue {
  const value = useContext(TripContext)
  if (!value) throw new Error('只能在旅程頁裡使用')
  return value
}
