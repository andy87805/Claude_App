import { createContext, useContext } from 'react'
import type { UseTrip } from '@/lib/useTrip'
import type { Snapshot } from '@/lib/types'

export type TripContextValue = Omit<UseTrip, 'view'> & {
  view: Snapshot
  /** 離線或連不上時為 false：可以看，不能改 */
  editable: boolean
  /** 成員編號 → 大頭貼 */
  avatars: Record<string, string>
}

export const TripContext = createContext<TripContextValue | null>(null)

export function useTripContext(): TripContextValue {
  const value = useContext(TripContext)
  if (!value) throw new Error('只能在旅程頁裡使用')
  return value
}
