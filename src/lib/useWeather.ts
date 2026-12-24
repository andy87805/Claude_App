import { useEffect, useMemo, useState } from 'react'
import { daysUntil } from './next'
import type { Spot } from './places'
import type { Snapshot } from './types'
import { useToday } from './useToday'
import { cities, type DayWeather, FORECAST_DAYS, type Forecast, fetchForecast, isFresh, locate, savedForecast, willRain } from './weather'

const AGAIN_MS = 30 * 60_000

type Found = { spot: Spot | null; forecast: Forecast | null; state: 'loading' | 'ok' | 'not-found' | 'failed' }

export type WeatherInfo = {
  /** 填的城市；沒填時沿用前面的 */
  city: string | null
  inherited: boolean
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
export function useWeather({ trip, days }: Snapshot): { info: Record<string, WeatherInfo>; rainy: number[] } {
  const today = useToday(trip.tz)
  const [found, setFound] = useState<Record<string, Found>>({})
  const list = days.map((d, i) => ({ ...d, city: cities(days)[i]!, away: daysUntil(d.date, today) }))
  const lastDate: Record<string, string> = {}
  for (const d of list) if (d.city && d.away >= 0 && d.away < FORECAST_DAYS) lastDate[d.city] = d.date
  const wanted = JSON.stringify(lastDate)

  useEffect(() => {
    let on = true
    const need = Object.entries(JSON.parse(wanted) as Record<string, string>)
    const put = (city: string, value: Found) => on && setFound((all) => ({ ...all, [city]: value }))

    const load = async (city: string, until: string) => {
      let spot: Spot | null = null
      let forecast: Forecast | null = null
      try {
        spot = await locate(city, trip.tz)
        if (!spot) return put(city, { spot, forecast, state: 'not-found' })
        forecast = savedForecast(spot)
        if (forecast) put(city, { spot, forecast, state: 'ok' })
        if (forecast && isFresh(forecast) && forecast.days.some((d) => d.date === until)) return
        put(city, { spot, forecast: await fetchForecast(spot, trip.tz), state: 'ok' })
      } catch {
        put(city, { spot, forecast, state: 'failed' })
      }
    }
    const loadAll = () => {
      if (document.visibilityState === 'visible') for (const [city, until] of need) void load(city, until)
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
    const info = Object.fromEntries(list.map((d, i): [string, WeatherInfo] => {
      const { spot, forecast, state } = (d.city && found[d.city]) || { spot: null, forecast: null, state: 'loading' as const }
      const day = d.away >= 0 ? (forecast?.days.find((w) => w.date === d.date) ?? null) : null
      const why = d.away < 0 ? 'past' : !d.city ? 'no-city' : d.away >= FORECAST_DAYS ? 'too-far' : day ? 'ok' : state === 'ok' ? 'failed' : state
      return [d.id, {
        city: d.city, inherited: !days[i]!.city.trim(), spot: spot?.name ?? null, day, why,
        staleAt: day && !isFresh(forecast!) ? forecast!.at : null, wait: list[0]!.away >= FORECAST_DAYS ? null : d.away - FORECAST_DAYS + 1,
      }]
    }))
    const rainy = days.flatMap((d, i) => (info[d.id]!.day && willRain(info[d.id]!.day!) ? [i + 1] : []))
    return { info, rainy }
    // list 是由 days 和 today 算出來的
  }, [days, today, found])
}
