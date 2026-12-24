import { useEffect, useMemo, useRef } from 'react'
import { Sticker } from '@/components/Sticker'
import { dayUrls } from '@/lib/gmaps'
import { calm, play } from '@/lib/motion'
import { road, travelText } from '@/lib/road'
import type { Timed } from '@/lib/schedule'
import type { Day } from '@/lib/types'
import { useTurn } from '@/lib/useTurn'

const DRIVE_MS = 3000

/** 今天路線：照順序排的貼紙，小車會開一趟 */
export function RouteTile({ day, timed, onPick }: { day: Day; timed: Timed[]; onPick(stopId: string): void }) {
  const tile = useTurn<HTMLElement>(day.id, 80)
  const stops = timed.map((t) => t.stop)
  const urls = dayUrls(stops, day.mode)
  const { width, height, points, path } = useMemo(() => road(timed.length), [timed.length])
  const line = useRef<SVGPathElement>(null)
  const car = useRef<HTMLElement>(null)
  const pins = useRef<HTMLOListElement>(null)
  const order = stops.map((s) => s.id).join()

  // 換天或換順序時開一趟。又有新變動時，重新從頭開
  useEffect(() => {
    const track = line.current!
    const length = track.getTotalLength()
    const put = (at: number) => {
      const a = track.getPointAtLength(at)
      const [back, ahead] = [track.getPointAtLength(Math.max(0, at - 2)), track.getPointAtLength(Math.min(length, at + 2))]
      const angle = Math.atan2(ahead.y - back.y, ahead.x - back.x)
      car.current!.style.cssText = `left:${(a.x / width) * 100}%;top:${(a.y / height) * 100}%;transform:translate(-50%,-50%) rotate(${angle}rad)`
      return a
    }
    put(0)
    if (calm() || points.length < 2) return
    const start = performance.now()
    let passed = 0
    let frame = requestAnimationFrame(function go(now) {
      const t = Math.min(1, Math.max(0, now - start) / DRIVE_MS)
      const a = put(length * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2))
      const near = points.findIndex(([x, y], i) => i >= passed && Math.hypot(a.x - x, a.y - y) < 14)
      if (near >= 0) {
        passed = near + 1
        const sticker = pins.current?.children[near]?.querySelector('.stk')
        if (sticker) play(sticker, [{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-8deg) scale(1.15)' }, { transform: 'none' }], { duration: 460, easing: 'ease-out' })
      }
      if (t < 1) frame = requestAnimationFrame(go)
    })
    return () => cancelAnimationFrame(frame)
  }, [order, width, height, points])

  return (
    <section className="tile route" ref={tile}>
      <header className="tile-head">
        <h2>今天路線</h2>
        {timed.length > 1 && <span className="pill">{travelText(timed)}</span>}
      </header>
      <div className="map" style={{ aspectRatio: `${width} / ${height}` }}>
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <path className="land" d={`M-9 26Q90 4 180 20T369 14V${height + 9}H-9z`} />
          <path className="line" ref={line} d={path} />
        </svg>
        <i className="car" ref={car}><Sticker id="car" /></i>
        <ol ref={pins}>
          {stops.map((s, i) => (
            <li key={s.id} style={{ left: `${(points[i]![0] / width) * 100}%`, top: `${(points[i]![1] / height) * 100}%` }}>
              <button type="button" aria-label={`第 ${i + 1} 站 ${s.name}`} onClick={() => onPick(s.id)}>
                <Sticker id={s.sticker} />
                <b>{i + 1}</b>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="note">圖上是順序，不是實際位置。</p>
      {day.mode === 'transit' && timed.length > 1 && <p className="note">大眾運輸要一段一段查，請按每一段的「導航」。</p>}
      {urls.map((url, i) => (
        <a key={url} className="btn dark" href={url} target="_blank" rel="noopener noreferrer">
          用 Google 地圖看整天路線{urls.length > 1 && `（${i + 1}/${urls.length}）`}
        </a>
      ))}
    </section>
  )
}
