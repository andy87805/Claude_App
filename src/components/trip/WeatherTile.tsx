import { useEffect, useId, useRef, useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { staysOn } from '@/lib/stays'
import { whenText } from '@/lib/text'
import type { Day, Stop } from '@/lib/types'
import { useToday } from '@/lib/useToday'
import type { WeatherInfo } from '@/lib/useWeather'
import { type DayWeather, type Hour, SKY_LABEL } from '@/lib/weather'
import { useTripContext } from './context'
import { StopPlacer } from './PlacePicker'

/** 不到 1 公分的雪不寫 */
const summary = ({ sky, rain, snow }: DayWeather) =>
  [SKY_LABEL[sky], rain !== null && `${sky === 'snow' ? '降水' : '降雨'} ${rain}%`, (snow ?? 0) >= 1 && `會積雪 ${Math.round(snow!)} 公分`].filter(Boolean).join('，')

export function WeatherTile({ day: date, info }: { day: Day; info: WeatherInfo }) {
  const { view } = useTripContext()
  const title = useId()
  const panel = useId()
  const [open, setOpen] = useState(false)
  const { day, by, city, spot, staleAt } = info
  const place = by === 'stay' ? '跟著今晚的住宿' : by === 'last' ? '跟著昨晚的住宿' : by === 'before' && !city ? '沿用前一天' : spot && (by === 'before' ? `沿用${spot}` : spot)
  const today = useToday(view.trip.tz)
  // 今天只看還沒過去的
  const now = date.date === today ? new Date().toLocaleString('sv-SE', { timeZone: view.trip.tz, hour: '2-digit' }) : null
  const hours = (day?.hours ?? []).filter((h) => now === null || h.hour >= Number(now))
  const bed = info.why === 'no-city' ? staysOn(view, date.date).find((n) => n.stop.lat == null)?.stop : undefined
  return (
    <section className="tile weather" data-sky={day?.sky} aria-labelledby={title}>
      {day ? (
        <div className="forecast">
          <Sticker id={`sky-${day.sky}`} size={56} />
          <p className="degrees">{day.high}° / {day.low}°</p>
          <p>{summary(day)}</p>
        </div>
      ) : bed ? <Unplaced stop={bed} /> : <Reason info={info} />}
      <div className="spot-side">
        <h2 id={title}>天氣{place && <small>{place}</small>}</h2>
        {staleAt && <p className="stale">{whenText(staleAt)} 更新</p>}
        {hours.length > 0 && <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>{open ? '收起' : '每小時'}</button>}
      </div>
      {open && hours.length > 0 && <ByHour key={date.id} id={panel} hours={hours} />}
    </section>
  )
}

/** 一整天從早上 6 點開始看，更早的往左滑 */
function ByHour({ id, hours }: { id: string; hours: Hour[] }) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const six = [...list.current!.children].find((li) => Number((li as HTMLElement).dataset.hour) >= 6) as HTMLElement | undefined
    if (six) list.current!.scrollLeft = six.offsetLeft
  }, [])
  return (
    <ol className="by-hour" id={id} ref={list} tabIndex={0} aria-label="每小時的天氣">
      {hours.map((h) => (
        <li key={h.hour} data-hour={h.hour}>
          <time>{String(h.hour).padStart(2, '0')}:00</time>
          <Sticker id={`sky-${h.sky}`} size={36} />
          <span className="sr">{SKY_LABEL[h.sky]}</span>
          <b>{h.temp}°</b>
          {h.snow > 0 ? <small><span className="sr">積雪 </span>{h.snow} 公分</small> : <small>{h.rain !== null && <><span className="sr">降雨機率 </span>{h.rain}%</>}</small>}
        </li>
      ))}
    </ol>
  )
}

/** 有住宿，只是還沒標位置 */
function Unplaced({ stop }: { stop: Stop }) {
  const { connected } = useTripContext()
  const [placing, setPlacing] = useState(false)
  return (
    <div className="reason unplaced">
      <p>「{stop.name}」還沒有地圖位置，標好就有天氣。</p>
      <button type="button" className="btn" disabled={!connected} onClick={() => setPlacing(true)}>標位置</button>
      {placing && <StopPlacer stop={stop} onClose={() => setPlacing(false)} />}
    </div>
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
