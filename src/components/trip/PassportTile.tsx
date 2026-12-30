import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { play, SPRING } from '@/lib/motion'
import { isPlace } from '@/lib/kinds'
import { dayStops } from '@/lib/ops'
import { dayLabel } from '@/lib/text'
import type { Stop } from '@/lib/types'
import { useTripContext } from './context'
import { FoldHead } from './FoldHead'

/** 等印好的圖飛到，墨水才出現 */
export const INK_DELAY_MS = 800

/** 全家共用的護照：整趟旅程的每一站一格，到了就蓋一個章。平常收起來 */
export function PassportTile({ onPick }: { onPick(stop: Stop): void }) {
  const { view } = useTripContext()
  const [open, setOpen] = useState(false)
  const panel = useId()
  const days = view.days.map((day, i) => ({ day, label: dayLabel(day.date, i), stops: dayStops(view, day.id).filter(isPlace) })).filter((d) => d.stops.length > 0)
  const all = days.flatMap((d) => d.stops)

  return (
    <section className={open ? 'tile folds passport open' : 'tile folds passport'} aria-label="蓋章護照">
      <FoldHead title="蓋章護照" open={open} panel={panel} onToggle={setOpen} extra={<span className="pill">{all.filter((s) => s.stamped).length} / {all.length}</span>} />
      {open && (
        <div className="stack" id={panel}>
          {all.length === 0 && <p>加了地點以後，每到一站就能蓋一個章。</p>}
          {days.map(({ day, label, stops }) => (
            <div key={day.id}>
              <h3>{label}</h3>
              <ol>
                {stops.map((s, i) => <li key={s.id}><Slot stop={s} tilt={((i * 7) % 5) * 6 - 12} onPick={() => onPick(s)} /></li>)}
              </ol>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Slot({ stop, tilt, onPick }: { stop: Stop; tilt: number; onPick(): void }) {
  const mark = useRef<HTMLSpanElement>(null)
  const last = useRef(stop.stamped)
  useLayoutEffect(() => {
    const before = last.current
    last.current = stop.stamped
    if (before || !stop.stamped) return
    const ink = play(mark.current!, [{ opacity: 0, scale: 1.8 }, { opacity: 1, scale: 1 }], { duration: 300, delay: INK_DELAY_MS, fill: 'backwards', easing: SPRING })
    return () => ink?.cancel()
  }, [stop.stamped])

  return (
    <button type="button" className={stop.stamped ? 'slot inked' : 'slot'} data-slot={stop.id} aria-label={`${stop.name}，${stop.stamped ? '蓋過章了' : '還沒蓋章'}`} onClick={onPick}>
      <span className="mark" ref={mark} style={{ rotate: stop.stamped ? `${tilt}deg` : undefined }}><Sticker id={stop.sticker} /></span>
      <span className="slot-name">{stop.name}</span>
    </button>
  )
}
