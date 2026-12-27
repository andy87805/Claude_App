import { useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { dayUrls, placeUrl } from '@/lib/gmaps'
import { travelText } from '@/lib/road'
import type { Timed } from '@/lib/schedule'
import type { Day, Stop } from '@/lib/types'
import type { Spot } from '@/lib/places'
import { spotOf } from '@/lib/useNear'
import { useTurn } from '@/lib/useTurn'
import { useTripContext } from './context'
import { DayMap, type Pin } from './DayMap'
import { StopPlacer } from './PlacePicker'
import { TrafficPanel } from './TrafficPanel'

/** 今天路線：每一站在地圖上的實際位置 */
export function RouteTile({ day, timed, near }: { day: Day; timed: Timed[]; near: Spot | null }) {
  const { connected } = useTripContext()
  const tile = useTurn<HTMLElement>(day.id, 80)
  const places = timed.filter((t) => t.number !== null)
  const stops = places.map((t) => t.stop)
  const [big, setBig] = useState(false)
  const [placing, setPlacing] = useState<Stop | null>(null)
  // 搭了飛機的前後不連在一起，只有真的要走的路才算
  const urls = dayUrls(timed.map((t) => t.stop), day.mode)
  const pins = stops.flatMap((s, i): Pin[] => {
    const spot = spotOf(s)
    return spot ? [{ id: s.id, name: s.name, sticker: s.sticker, number: i + 1, lat: spot.lat, lon: spot.lon, url: placeUrl(s) }] : []
  })
  const lost = stops.filter((s) => !spotOf(s))

  return (
    <section className="tile route" ref={tile} aria-label="今天路線">
      <header className="tile-head">
        <h2>今天路線</h2>
        {places.length > 1 && <span className="pill">{travelText(timed)}</span>}
      </header>
      <span id="car-art" hidden><Sticker id="car" /></span>
      {(pins.length > 0 || near) && (
        <DayMap pins={pins} near={near} />
      )}
      {pins.length > 0 && <p className="note">點地圖上的景點，會打開 Google 地圖。{pins.length > 1 && '虛線是順序，不是實際走的路。'}</p>}
      {lost.map((s) => (
        <div key={s.id} className="lost">
          <p>「{s.name}」還沒標位置</p>
          <button type="button" className="btn" disabled={!connected} aria-label={`標出${s.name}的位置`} onClick={() => setPlacing(s)}>選位置</button>
        </div>
      ))}
      <div className="row tools">
        {pins.length > 0 && <button type="button" className="btn" onClick={() => setBig(true)}>放大地圖</button>}
        <TrafficPanel day={day} timed={timed} />
      </div>
      {day.mode === 'transit' && places.length > 1 && <p className="note">大眾運輸要一段一段查，請按每一段的「導航」。</p>}
      {urls.map((url, i) => (
        <a key={url} className="btn dark" href={url} target="_blank" rel="noopener noreferrer">
          用 Google 地圖看整天路線{urls.length > 1 && `（${i + 1}/${urls.length}）`}
        </a>
      ))}
      {big && (
        <Sheet title="今天路線" onClose={() => setBig(false)}>
          <DayMap lively pins={pins} near={near} />
        </Sheet>
      )}
      {placing && <StopPlacer stop={placing} onClose={() => setPlacing(null)} />}
    </section>
  )
}
