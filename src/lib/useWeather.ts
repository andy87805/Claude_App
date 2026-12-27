import { useEffect, useMemo, useState } from 'react'
import { daysUntil } from './next'
import type { Spot } from './places'
import type { Snapshot } from './types'
import { useToday } from './useToday'
import { type DayWeather, FORECAST_DAYS, type Forecast, fetchForecast, isFresh, locate, savedForecast, willRain } from './weather'
import { type Where, whereabouts } from './where'

const AGAIN_MS = 30 * 60_000

type Found = { spot: Spot | null; forecast: Forecast | null; state: 'loading' | 'ok' | 'not-found' | 'failed' }

export type WeatherInfo = {
  /** 看哪裡的天氣：填的城市、住宿，或沿用前一天 */
  by: Where['by']
  /** 填的城市 */
  city: string | null
  /** 用的是哪裡的天氣 */
  spot: string | null
  day: DayWeather | null
  /** 不夠新時，說明是什麼時候查到的 */
  staleAt: string | null
  why: 'ok' | 'no-city' | 'not-found' | 'too-far' | 'past' | 'failed' | 'loading'
  /** 再過幾天才有預報；連出發那天都還沒有時是 null */
  wait: number | null
}

/** 每一天的天氣。這支手機自己查，查過的存 3 小時；查不到只影響天氣，其他照常 */
export function useWeather({ trip, days, stops }: Snapshot): { info: Record<string, WeatherInfo>; rainy: number[] } {
  const today = useToday(trip.tz)
  const [found, setFound] = useState<Record<string, Found>>({})
  const list = useMemo(() => {
    const where = whereabouts({ days, stops })
    return days.map((d, i) => ({ id: d.id, date: d.date, ...where[i]!, away: daysUntil(d.date, today) }))
  }, [days, stops, today])
  // 每個地方查到最後需要的那一天
  const last: Record<string, { city: string | null; spot: Spot | null; until: string }> = {}
  for (const { by, key, city, spot, away, date } of list) if (by !== 'none' && away >= 0 && away < FORECAST_DAYS) last[key] = { city, spot, until: date }
  const wanted = JSON.stringify(last)

  useEffect(() => {
    let on = true
    const need = Object.entries(JSON.parse(wanted) as typeof last)
    const put = (key: string, value: Found) => on && setFound((all) => ({ ...all, [key]: value }))

    const load = async (key: string, { city, spot, until }: (typeof last)[string]) => {
      let forecast: Forecast | null = null
      try {
        spot ??= await locate(city!, trip.tz)
        if (!spot) return put(key, { spot, forecast, state: 'not-found' })
        forecast = savedForecast(spot)
        if (forecast) put(key, { spot, forecast, state: 'ok' })
        if (forecast && isFresh(forecast) && forecast.days.some((d) => d.date === until)) return
        put(key, { spot, forecast: await fetchForecast(spot, trip.tz), state: 'ok' })
      } catch {
        put(key, { spot, forecast, state: 'failed' })
      }
    }
    const loadAll = () => {
      if (document.visibilityState === 'visible') for (const [key, what] of need) void load(key, what)
    }
    loadAll()
    const timer = setInterval(loadAll, AGAIN_MS)
    document.addEventListener('visibilitychange', loadAll)
    addEventListener('online', loadAll)
    return () => {
      on = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', loadAll)
      removeEventListener('online', loadAll)
    }
  }, [wanted, trip.tz])

  return useMemo(() => {
    const info = Object.fromEntries(list.map((d): [string, WeatherInfo] => {
      const { spot, forecast, state } = found[d.key] ?? { spot: null, forecast: null, state: 'loading' as const }
      const day = d.away >= 0 ? (forecast?.days.find((w) => w.date === d.date) ?? null) : null
      const why = d.away < 0 ? 'past' : d.by === 'none' ? 'no-city' : d.away >= FORECAST_DAYS ? 'too-far' : day ? 'ok' : state === 'ok' ? 'failed' : state
      return [d.id, {
        by: d.by, city: d.city, spot: spot?.name ?? null, day, why,
        staleAt: day && !isFresh(forecast!) ? forecast!.at : null, wait: list[0]!.away >= FORECAST_DAYS ? null : d.away - FORECAST_DAYS + 1,
      }]
    }))
    const rainy = days.flatMap((d, i) => (info[d.id]!.day && willRain(info[d.id]!.day!) ? [i + 1] : []))
    return { info, rainy }
  }, [days, list, found])
}
