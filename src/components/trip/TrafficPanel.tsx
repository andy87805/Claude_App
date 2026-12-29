import { useState } from 'react'
import { askTraffic } from '@/lib/api'
import type { Timed } from '@/lib/schedule'
import { dateText, durationText } from '@/lib/text'
import { type Drive, driveLegs, hasTraffic } from '@/lib/traffic'
import type { Day } from '@/lib/types'
import { useTripContext } from './context'

const WHY = {
  off: '查路況還沒開通。先按下面的 Google 地圖看。',
  denied: '這支手機不在這趟旅程裡。',
  failed: '現在查不到路況，等一下再試，或按下面的 Google 地圖看。',
}

/** 按了才查：當天每段開車要多久。查完可以一次填進行程 */
export function TrafficPanel({ day, timed }: { day: Day; timed: Timed[] }) {
  const { view, dispatch, connected, notify } = useTripContext()
  const legs = driveLegs(day, timed)
  // 換了一天、換了順序，舊的結果就不算數
  const key = JSON.stringify([day.id, day.startMin, legs.map((l) => [l.from.id, l.to.id, l.from.lat, l.from.lon, l.to.lat, l.to.lon])])
  const [result, setResult] = useState<{ key: string; drives?: Drive[]; message?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const shown = result?.key === key ? result : null

  if (legs.length === 0) return null
  if (!hasTraffic(view.trip.tz)) return <p className="note">這個國家查不到路況，請按每一段的「導航」看 Google 地圖。</p>

  async function ask() {
    setBusy(true)
    const answer = await askTraffic(view.trip.id, day.id)
    setResult(answer.ok ? { key, drives: answer.drives } : { key, message: WHY[answer.why] })
    setBusy(false)
  }

  const found = shown?.drives?.filter((d) => d.minutes !== null) ?? []
  const number = (id: string) => timed.find((t) => t.stop.id === id)?.number
  const name = (id: string) => timed.find((t) => t.stop.id === id)?.stop.name

  function fill() {
    for (const d of found) dispatch({ t: 'leg.set', fromStop: d.from, toStop: d.to, mode: 'drive', minutes: d.minutes })
    setResult(null)
    notify('時間填好了')
  }

  return (
    <>
      <button type="button" className="btn" disabled={busy || !connected} onClick={ask}>{busy ? '查詢中…' : '查路況和開車時間'}</button>
      {shown?.message && <p className="note" role="status">{shown.message}</p>}
      {shown?.drives && (
        <div className="traffic" role="group" aria-label="開車時間">
          <ol>
            {shown.drives.map((d) => (
              <li key={d.from}>
                <span className="hop" aria-hidden="true"><b>{number(d.from)}</b><b>{number(d.to)}</b></span>
                <span className="sr">{name(d.from)}到{name(d.to)}</span>
                <span><strong>{d.minutes === null ? '查不到開車的路' : durationText(d.minutes)}</strong>{d.delay > 0 && <small>塞車多 {d.delay} 分</small>}</span>
                <small>{d.minutes !== null && (d.at ? `${d.at} 出發` : '現在出發')}</small>
              </li>
            ))}
          </ol>
          {found.length > 0 && <button type="button" className="btn dark" onClick={fill}>把時間填進行程</button>}
          <p className="note">{found.some((d) => d.at) ? `用 ${dateText(day.date)}平常的車流推算，當天再查會更準。` : '依現在的路況計算。'}資料：TomTom</p>
        </div>
      )}
    </>
  )
}
