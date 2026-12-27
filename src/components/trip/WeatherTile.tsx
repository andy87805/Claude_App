import { useId } from 'react'
import { Sticker } from '@/components/Sticker'
import { whenText } from '@/lib/text'
import type { WeatherInfo } from '@/lib/useWeather'
import { SKY_LABEL } from '@/lib/weather'

export function WeatherTile({ info }: { info: WeatherInfo }) {
  const title = useId()
  const { day, by, city, spot, staleAt } = info
  const place = by === 'stay' ? '跟著今晚的住宿' : by === 'last' ? '跟著昨晚的住宿' : by === 'before' && !city ? '沿用前一天' : spot && (by === 'before' ? `沿用${spot}` : spot)
  return (
    <section className="tile weather" data-sky={day?.sky} aria-labelledby={title}>
      <h2 id={title}>天氣{place && <small>{place}</small>}</h2>
      {day ? (
        <div className="forecast">
          <Sticker id={`sky-${day.sky}`} size={66} />
          <p className="degrees">{day.high}° / {day.low}°</p>
          <p>{SKY_LABEL[day.sky]}{day.rain !== null && `，${day.sky === 'snow' ? '降水' : '降雨'} ${day.rain}%`}</p>
        </div>
      ) : (
        <Reason info={info} />
      )}
      {staleAt && <p className="stale">{whenText(staleAt)} 更新</p>}
    </section>
  )
}

function Reason({ info: { why, city, wait } }: { info: WeatherInfo }) {
  const text = {
    ok: '',
    loading: '查詢中…',
    past: '這天已經過去了。',
    'no-city': '加上住宿，或在「當天設定」填上城市，就會有天氣。',
    'not-found': `找不到「${city}」。換個寫法，例如只寫「台南」。`,
    'too-far': wait === null ? '出發前 16 天會有預報。' : `再過 ${wait} 天會有預報。`,
    failed: '現在查不到天氣，晚點會再試。',
  }[why]
  return <p className="reason">{text}</p>
}
