import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CatRider } from '@/components/Cat'
import { Scene } from '@/components/Scene'
import { Sticker } from '@/components/Sticker'
import { isRide } from '@/lib/kinds'
import { play } from '@/lib/motion'
import { canStamp, daysUntil, nextStop } from '@/lib/next'
import { clock, type Timed } from '@/lib/schedule'
import { durationText, MODE_LABEL } from '@/lib/text'
import type { Day } from '@/lib/types'
import { useToday } from '@/lib/useToday'
import type { Sky } from '@/lib/weather'
import { useTripContext } from './context'
import { StampButton } from './StampButton'

/** 布偶貓騎車去下一站 */
export function HeroTile({ day, timed, sky }: { day: Day; timed: Timed[]; sky: Sky }) {
  const { trip, me } = useTripContext().view
  const today = useToday(trip.tz)
  const tile = useRef<HTMLElement>(null)
  const cat = useRef<HTMLSpanElement>(null)

  // 捲到看不見時停下來，省電
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => tile.current?.classList.toggle('off', !e!.isIntersecting))
    watch.observe(tile.current!)
    return () => watch.disconnect()
  }, [])

  const next = nextStop(timed)
  const places = timed.filter((t) => t.number !== null)
  const last = places.at(-1)
  // 整天只有搭車搭飛機時，顯示自己要搭的那一班
  const ride = last ? undefined : timed.find(({ stop: s }) => isRide(s) && (!s.flight?.who.length || s.flight.who.includes(me)))
  const isToday = day.date === today
  const done = !next && last
  const stampable = next && canStamp(day.date, today)
  const wait = daysUntil(trip.startDate, today)
  const leg = next?.leg

  const jump = () =>
    cat.current && play(cat.current, [
      { transform: 'none' },
      { transform: 'translateY(-46px) rotate(-14deg)', easing: 'ease-in' },
      { transform: 'translateY(0) rotate(4deg)' },
      { transform: 'none' },
    ], { duration: 760, easing: 'ease-out' })

  return (
    <section className={stampable ? 'tile hero stampable' : 'tile hero'} data-sky={sky} ref={tile}>
      <Scene sky={sky} />
      <div className="hero-text">
        <div>
          <h2>{ride ? (ride.stop.flight ? '你的航班' : '要搭的車') : done ? '章都蓋好了' : !next || next !== places[0] || isToday ? '下一站' : '第一站'}</h2>
          <p className="next" data-testid="next">{(next ?? ride)?.stop.name ?? (!done ? '這天還沒有地點' : isToday ? '今天都走完了' : '這天都走完了')}</p>
        </div>
        <div className="when">
          {(next ?? ride)?.arrive != null && <b>{clock((next ?? ride)!.arrive)}</b>}
          {leg?.minutes != null && <p>{MODE_LABEL[leg.mode]} {durationText(leg.minutes)}</p>}
          {wait > 0 && <p>還有 {wait} 天出發</p>}
        </div>
      </div>
      {last && <Landmark id={(next ?? last).stop.id} sticker={(next ?? last).stop.sticker} />}
      {ride && <Landmark id={ride.stop.id} sticker={ride.stop.sticker} />}
      <button type="button" className="cat" aria-label="摸摸布偶貓" onClick={jump}>
        <span ref={cat}><CatRider /></span>
      </button>
      {stampable && <StampButton stop={next.stop} />}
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
