import { useEffect, useMemo, useSyncExternalStore } from 'react'
import * as api from './api'
import { createTripStore, type TripState, type TripStore } from './tripStore'

const SERVER_STATE: TripState = { view: null, status: 'loading', savedAt: null, online: [], notice: null, waiting: [] }

export type UseTrip = TripState & Pick<TripStore, 'dispatch' | 'undo' | 'notify' | 'clearNotice' | 'refresh'>

export function useTrip(tripId: string): UseTrip {
  const store = useMemo(
    () => (typeof window === 'undefined' ? null : createTripStore(tripId, { ...api, storage: localStorage })),
    [tripId],
  )
  useEffect(() => {
    store?.start()
    return () => store?.stop()
  }, [store])
  const state = useSyncExternalStore(
    store?.subscribe ?? (() => () => {}),
    store?.getState ?? (() => SERVER_STATE),
    () => SERVER_STATE,
  )
  return useMemo(() => ({ ...(store as TripStore), ...state }), [store, state])
}
