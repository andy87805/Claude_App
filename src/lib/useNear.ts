import { useEffect, useMemo, useState } from 'react'
import { useTripContext } from '@/components/trip/context'
import { knownPlace, type Spot } from './places'
import type { Stop } from './types'
import { locate } from './weather'
import { whereabouts } from './where'

/** 這一站選好的位置 */
export const spotOf = (s: Stop): Spot | null => (s.lat != null && s.lon != null ? { name: s.name, lat: s.lat, lon: s.lon } : null)

/** 某一天大概在哪裡：先看城市、住宿或旅程名稱，都不知道就看 stops 裡最後一個有位置的。undefined 是還在查城市 */
export function useNear(dayId: string, stops: Stop[]): Spot | null | undefined {
  const { view } = useTripContext()
  const { tz, name } = view.trip
  const where = useMemo(() => whereabouts(view), [view])[view.days.findIndex((d) => d.id === dayId)]
  const city = where?.city ?? null
  const at = JSON.stringify(where?.spot ?? null)
  const known = useMemo(() => (JSON.parse(at) as Spot | null) ?? knownPlace(city ?? name, tz), [at, city, name, tz])
  const [far, setFar] = useState<{ city: string; spot: Spot | null } | null>(null)

  useEffect(() => {
    if (known || !city) return
    let on = true
    locate(city, tz).catch(() => null).then((s) => on && setFar({ city, spot: s ?? knownPlace(name, tz) }))
    return () => {
      on = false
    }
  }, [known, city, name, tz])

  // 內容一樣就用同一個物件，地圖才不會重畫
  const spot = JSON.stringify(stops.map(spotOf).findLast(Boolean) ?? null)
  return useMemo(() => {
    if (known) return known
    if (city && far?.city !== city) return undefined
    return (city ? far!.spot : null) ?? (JSON.parse(spot) as Spot | null)
  }, [known, city, far, spot])
}
