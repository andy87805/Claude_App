import { knownPlace, type Spot } from './places'

export type Sky = 'sun' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'
export type DayWeather = { date: string; sky: Sky; high: number; low: number; rain: number | null }
export type Forecast = { at: string; days: DayWeather[] }

export const SKY_LABEL: Record<Sky, string> = { sun: '晴', cloud: '多雲', fog: '起霧', rain: '下雨', snow: '下雪', storm: '雷雨' }
/** 預報包含今天共 16 天 */
export const FORECAST_DAYS = 16

const FRESH_MS = 3 * 60 * 60_000
const TIMEOUT_MS = 8000
/** 一個時區對應好幾國的不放，免得查不到 */
export const COUNTRY: Record<string, string> = { 'Asia/Taipei': 'TW', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN' }

/** 世界氣象組織的天氣代碼 */
export function skyOf(code: number): Sky {
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 51) return 'rain'
  if (code >= 45) return 'fog'
  return code >= 2 ? 'cloud' : 'sun'
}

export const willRain = (w: DayWeather): boolean => w.sky === 'rain' || w.sky === 'storm' || (w.rain ?? 0) >= 50

export const rainText = (days: number[]): string => (days.length ? `第 ${days.join('、')} 天會下雨` : '')

/** 把天氣服務的回應整理成一天一筆，缺溫度的日子略過 */
export function parseForecast(data: unknown): DayWeather[] {
  const daily = (data as { daily?: Record<string, unknown[] | undefined> } | null)?.daily
  const num = (key: string, i: number) => {
    const v = daily?.[key]?.[i]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  }
  return (daily?.time ?? []).flatMap((date, i) => {
    const [code, high, low] = [num('weather_code', i), num('temperature_2m_max', i), num('temperature_2m_min', i)]
    if (typeof date !== 'string' || code === null || high === null || low === null) return []
    return [{ date, sky: skyOf(code), high: Math.round(high), low: Math.round(low), rain: num('precipitation_probability_max', i) }]
  })
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 空間不足：下次再查一次就好
  }
}

async function get(url: string, params: Record<string, string>): Promise<unknown> {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(TIMEOUT_MS), referrerPolicy: 'no-referrer' })
  if (!res.ok) throw new Error(`weather ${res.status}`)
  return res.json()
}

/** 城市在哪裡。內建表沒有的才去查，查過就記住（包括查不到） */
export async function locate(city: string, tz: string): Promise<Spot | null> {
  const known = knownPlace(city, tz)
  if (known) return known
  const country = COUNTRY[tz]
  const key = `spot:${country ?? ''}:${city}`
  const saved = read<{ spot: Spot | null }>(key)
  if (saved) return saved.spot
  const data = (await get('https://geocoding-api.open-meteo.com/v1/search', {
    name: city, count: '1', language: 'zh', format: 'json', ...(country && { countryCode: country }),
  })) as { results?: { name: string; latitude: number; longitude: number }[] }
  const hit = data.results?.[0]
  const spot = hit ? { name: hit.name, lat: hit.latitude, lon: hit.longitude } : null
  save(key, { spot })
  return spot
}

const loading = new Map<string, Promise<Forecast>>()
const keyOf = (spot: Spot) => `weather:${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}`

/** 這支手機上次查到的預報 */
export const savedForecast = (spot: Spot): Forecast | null => read<Forecast>(keyOf(spot))
export const isFresh = (f: Forecast, now = Date.now()): boolean => now - Date.parse(f.at) < FRESH_MS

/** 查 16 天預報。同一個地方同時只查一次 */
export function fetchForecast(spot: Spot, tz: string): Promise<Forecast> {
  const key = keyOf(spot)
  const running = loading.get(key)
  if (running) return running
  const job = get('https://api.open-meteo.com/v1/forecast', {
    latitude: spot.lat.toFixed(2), longitude: spot.lon.toFixed(2), timezone: tz, forecast_days: String(FORECAST_DAYS),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  })
    .then((data) => {
      const forecast = { at: new Date().toISOString(), days: parseForecast(data) }
      if (!forecast.days.length) throw new Error('weather empty')
      save(key, forecast)
      return forecast
    })
    .finally(() => loading.delete(key))
  loading.set(key, job)
  return job
}

/** 這個位置用哪個時區 */
export async function zoneAt(lat: number, lon: number): Promise<string | null> {
  const data = (await get('https://api.open-meteo.com/v1/forecast', {
    latitude: lat.toFixed(2), longitude: lon.toFixed(2), timezone: 'auto', forecast_days: '1', daily: 'weather_code',
  })) as { timezone?: string }
  return data.timezone?.includes('/') ? data.timezone : null
}
