import { useEffect, useMemo, useRef, useState } from 'react'
import { useTripContext } from '@/components/trip/context'
import { placeStop } from './api'
import { findPlace } from './geo'
import { knownPlace, type Spot } from './places'
import type { Day, Stop } from './types'
import { cities, locate } from './weather'

/** 同時在線的手機錯開，前面的先查，後面的通常就不用查了 */
const TURN_MS = 4000
const START_MS = 500
/** 查到了但還沒存進去（例如剛加的地點還在送出） */
const RETRY_MS = 3000

export type Places = {
  /** 地點編號 → 位置 */
  spots: Record<string, Spot>
  /** 正在找的地點 */
  busy: string[]
  /** 當天在哪裡附近 */
  near: Spot | null
}

/** 當天每個地點的實際位置。還沒有的自動去查，查到就存起來給全家用 */
export function usePlaces(day: Day, stops: Stop[]): Places {
  const { view, editable, online } = useTripContext()
  const { id: tripId, tz, name: tripName } = view.trip
  const city = cities(view.days)[view.days.indexOf(day)] ?? null
  // undefined 是還在找城市
  const [base, setBase] = useState<Spot | null | undefined>(undefined)
  const [found, setFound] = useState<Record<string, Spot>>({})
  const [busy, setBusy] = useState<string[]>([])
  const [again, setAgain] = useState(0)

  useEffect(() => {
    let on = true
    const known = knownPlace(city ?? tripName, tz)
    setBase(known ?? (city ? undefined : null))
    if (!known && city) locate(city, tz).catch(() => null).then((s) => on && setBase(s ?? knownPlace(tripName, tz)))
    return () => {
      on = false
    }
  }, [city, tripName, tz])

  const spots = useMemo(() => Object.fromEntries(stops.flatMap((s): [string, Spot][] => {
    const spot = s.lat != null && s.lon != null ? { name: s.name, lat: s.lat, lon: s.lon } : found[`${s.id}:${s.name}`]
    return spot ? [[s.id, spot]] : []
  })), [stops, found])
  // 內容一樣就用同一個物件，地圖才不會重畫
  const where = JSON.stringify(base ?? Object.values(spots)[0] ?? null)
  const near = useMemo(() => JSON.parse(where) as Spot | null, [where])

  const todo = JSON.stringify(stops.filter((s) => s.lat == null).map(({ id, name }) => ({ id, name })))
  const turn = useRef(0)
  turn.current = Math.max(0, [...online].sort().indexOf(view.me))
  const nearNow = useRef(near)
  nearNow.current = near
  useEffect(() => {
    const list = JSON.parse(todo) as { id: string; name: string }[]
    if (!editable || base === undefined || list.length === 0) return setBusy([])
    let on = true
    let retry: ReturnType<typeof setTimeout> | undefined
    setBusy(list.map((s) => s.id))
    const timer = setTimeout(async () => {
      let unsaved = false
      for (const stop of list) {
        try {
          const spot = await findPlace(stop.name, tz, nearNow.current)
          if (!on) return
          if (spot) {
            setFound((all) => ({ ...all, [`${stop.id}:${stop.name}`]: spot }))
            if (!(await placeStop(tripId, stop, spot, false))) unsaved = true
          }
        } catch {
          // 連不上：下次打開再找
        }
        if (!on) return
        setBusy((all) => all.filter((id) => id !== stop.id))
      }
      if (unsaved && again < 5) retry = setTimeout(() => setAgain(again + 1), RETRY_MS)
    }, START_MS + turn.current * TURN_MS)
    return () => {
      on = false
      clearTimeout(timer)
      clearTimeout(retry)
    }
  }, [todo, editable, base, tripId, tz, again])

  return { spots, busy, near }
}
