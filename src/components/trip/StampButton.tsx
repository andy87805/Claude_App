import { useRef } from 'react'
import { Sticker } from '@/components/Sticker'
import { flyTo, play } from '@/lib/motion'
import type { Stop } from '@/lib/types'
import { usePause } from '@/lib/usePause'
import { useTripContext } from './context'
import { INK_DELAY_MS } from './PassportTile'

const DROP_MS = 240

/** 到了，蓋章：印章從上面落下，印好的圖飛進護照 */
export function StampButton({ stop }: { stop: Stop }) {
  const { dispatch, editable } = useTripContext()
  const button = useRef<HTMLButtonElement>(null)
  const paused = usePause(stop.id)

  const press = () => {
    if (paused) return
    show(button.current!, stop.id)
    void dispatch({ t: 'stop.update', id: stop.id, patch: { stamped: true } })
  }
  return (
    <button type="button" className="btn dark stamp-button" ref={button} disabled={!editable} aria-disabled={paused} onClick={press}>
      <Sticker id="stamp" size={34} />
      到了，蓋章
    </button>
  )
}

/** 資料已經存了，這裡只是演出 */
function show(button: HTMLElement, stopId: string) {
  const copy = (el: Element | null | undefined) => {
    const node = document.createElement('div')
    if (el) node.append(el.cloneNode(true))
    return node
  }
  const target = button.getBoundingClientRect()
  const above = new DOMRect(target.x, target.y - 150, target.width, target.height)
  const slot = document.querySelector(`[data-slot="${stopId}"] .stk`)
  const goal = slot?.getBoundingClientRect()
  const visible = goal && goal.top >= 0 && goal.bottom <= innerHeight
  flyTo(copy(button.querySelector('.stk')), above, target, {
    size: 84, ms: DROP_MS, up: 0,
    onLand: () => {
      play(button, [{ transform: 'none' }, { transform: 'scale(.94, .8)' }, { transform: 'none' }], { duration: 260 })
      if (visible) flyTo(copy(slot), target, goal, { size: 64, ms: INK_DELAY_MS - DROP_MS, up: 90, spin: 360, pop: 0.4, end: goal.width / 64 })
    },
  })
}
