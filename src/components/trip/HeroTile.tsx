import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CatRider } from '@/components/Cat'
import { Sticker } from '@/components/Sticker'
import { play } from '@/lib/motion'
import { daysUntil, localNow, nextStop } from '@/lib/next'
import { clock, type Timed } from '@/lib/schedule'
import { durationText, MODE_LABEL } from '@/lib/text'
import type { Day } from '@/lib/types'
import { useTripContext } from './context'
import { Scene } from './Scene'

const TICK_MS = 30_000

/** 布偶貓騎車去下一站 */
export function HeroTile({ day, timed }: { day: Day; timed: Timed[] }) {
  const { trip } = useTripContext().view
  const [now, setNow] = useState(() => localNow(trip.tz))
  const tile = useRef<HTMLElement>(null)
  const cat = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const timer = setInterval(() => setNow(localNow(trip.tz)), TICK_MS)
    return () => clearInterval(timer)
  }, [trip.tz])

  // 捲到看不見時停下來，省電
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => tile.current?.classList.toggle('off', !e!.isIntersecting))
    watch.observe(tile.current!)
    return () => watch.disconnect()
  }, [])

  const isToday = day.date === now.date
  const next = nextStop(timed, isToday, now.min)
  const over = isToday && next?.leave != null && next.leave <= now.min
  const wait = daysUntil(trip.startDate, now.date)
  const leg = next?.leg

  const jump = () =>
    cat.current && play(cat.current, [
      { transform: 'none' },
      { transform: 'translateY(-46px) rotate(-14deg)', easing: 'ease-in' },
      { transform: 'translateY(0) rotate(4deg)' },
      { transform: 'none' },
    ], { duration: 760, easing: 'ease-out' })

  return (
    <section className="tile hero" ref={tile}>
      <Scene />
      <div className="hero-text">
        <div>
          <h2>{!next ? '下一站' : over ? '今天最後一站' : isToday ? '下一站' : '第一站'}</h2>
          <p className="next" data-testid="next">{next?.stop.name ?? '這天還沒有地點'}</p>
          {wait > 0 && <p className="wait">還有 {wait} 天出發</p>}
        </div>
        {next && next.arrive !== null && (
          <p className="when">
            <b>{clock(next.arrive)}</b>
            {leg?.minutes != null && <span>{MODE_LABEL[leg.mode]} {durationText(leg.minutes)}</span>}
          </p>
        )}
      </div>
      {next && <Landmark id={next.stop.id} sticker={next.stop.sticker} />}
      <button type="button" className="cat" aria-label="摸摸布偶貓" onClick={jump}>
        <span ref={cat}><CatRider /></span>
      </button>
    </section>
  )
}

/** 路邊的下一站。換站時舊的往後退走，新的從前面過來 */
function Landmark({ id, sticker }: { id: string; sticker: string }) {
  const here = useRef<HTMLDivElement>(null)
  const old = useRef<HTMLDivElement>(null)
  const shown = useRef({ id, sticker })
  const [gone, setGone] = useState<string | null>(null)

  useLayoutEffect(() => {
    const last = shown.current
    shown.current = { id, sticker }
    if (last.id === id) return
    const arrive = play(here.current!, [{ transform: 'translateX(260px)' }, { transform: 'none' }], { duration: 900, delay: 260, fill: 'backwards', easing: 'cubic-bezier(.1,.8,.2,1)' })
    if (arrive) setGone(last.sticker)
    return () => arrive?.cancel()
  }, [id, sticker])

  useLayoutEffect(() => {
    if (!gone) return
    const leave = play(old.current!, [{ transform: 'none' }, { transform: 'translateX(-420px)' }], { duration: 480, easing: 'ease-in', fill: 'forwards' })
    if (!leave) return setGone(null)
    leave.onfinish = () => setGone(null)
  }, [gone])

  return (
    <>
      {gone && <div className="landmark" ref={old}><Sticker id={gone} /></div>}
      <div className="landmark" ref={here}><Sticker id={sticker} /></div>
    </>
  )
}
