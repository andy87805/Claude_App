import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import { schedule } from '@/lib/schedule'
import type { Day, Stop } from '@/lib/types'
import { useTripContext } from './context'
import { LegRow } from './LegRow'
import { StopCard } from './StopCard'

type Drag = {
  id: string
  /** 開始拖曳時每一站在頁面上的位置 */
  boxes: { id: string; top: number; height: number }[]
  from: number
  startY: number
  clientY: number
  dy: number
  to: number
}

/** 靠近螢幕上下緣時自動捲動 */
const EDGE = 90

export function StopList({ day, stops }: { day: Day; stops: Stop[] }) {
  const { view, dispatch, editable } = useTripContext()
  const [openId, setOpenId] = useState<string | null>(null)
  // 快速放開時，最後一次移動可能還沒重新繪製，所以用 ref 保存最新的拖曳狀態
  const held = useRef<Drag | null>(null)
  const [drag, showDrag] = useState<Drag | null>(null)
  const setDrag = (next: Drag | null) => {
    held.current = next
    showDrag(next)
  }
  const [said, setSaid] = useState('')
  const items = useRef(new Map<string, HTMLLIElement>())
  const grips = useRef(new Map<string, HTMLButtonElement>())
  const refocus = useRef<string | null>(null)
  const timed = schedule(day, stops, view.legs)

  // 用鍵盤移動後，瀏覽器會讓把手失去焦點，要放回來
  const orderKey = stops.map((s) => s.id).join()
  useLayoutEffect(() => {
    if (refocus.current) grips.current.get(refocus.current)?.focus()
    refocus.current = null
  }, [orderKey])

  /** 把 id 放到第 to 個位置（不含自己） */
  function move(id: string, to: number) {
    const stop = stops.find((s) => s.id === id)
    if (!stop) return
    const rest = dayStops(view, day.id).filter((s) => s.id !== id)
    dispatch({ t: 'stop.move', id, dayId: day.id, rank: rankAt(rest, to) })
    setSaid(`${stop.name}，第 ${to + 1} 個，共 ${stops.length} 個`)
  }

  function onKey(e: KeyboardEvent, index: number) {
    const to = index + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)
    if (to === index) return
    e.preventDefault()
    if (!editable || to < 0 || to >= stops.length) return
    refocus.current = stops[index]!.id
    move(stops[index]!.id, to)
  }

  function onPointerDown(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (!editable || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const boxes = stops.map((s) => {
      const box = items.current.get(s.id)!.getBoundingClientRect()
      return { id: s.id, top: box.top + scrollY, height: box.height }
    })
    setDrag({ id: stops[index]!.id, boxes, from: index, startY: e.clientY + scrollY, clientY: e.clientY, dy: 0, to: index })
  }

  function follow(clientY: number) {
    const d = held.current
    if (!d) return
    const dy = clientY + scrollY - d.startY
    const me = d.boxes[d.from]!
    const edge = dy < 0 ? me.top + dy : me.top + me.height + dy
    // 自己的前緣越過別站的中線，就換位置
    const to = d.boxes.reduce((n, b, i) => {
      const middle = b.top + b.height / 2
      if (i < d.from && edge < middle) return n - 1
      if (i > d.from && edge > middle) return n + 1
      return n
    }, d.from)
    setDrag({ ...d, clientY, dy, to })
  }

  function drop(clientY: number) {
    follow(clientY)
    const drag = held.current
    if (!drag) return
    setDrag(null)
    if (drag.to === drag.from) return
    // 拖曳期間家人可能改過順序，所以用「放在誰的後面」決定位置
    const before = drag.boxes.filter((b) => b.id !== drag.id)[drag.to - 1]?.id
    const rest = stops.filter((s) => s.id !== drag.id)
    const at = rest.findIndex((s) => s.id === before)
    move(drag.id, before === undefined ? 0 : at === -1 ? Math.min(drag.to, rest.length) : at + 1)
  }

  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    let frame = requestAnimationFrame(function tick() {
      const y = held.current?.clientY ?? innerHeight / 2
      const speed = y < EDGE ? (y - EDGE) / 6 : y > innerHeight - EDGE ? (y - innerHeight + EDGE) / 6 : 0
      if (speed) {
        scrollBy(0, speed)
        follow(y)
      }
      frame = requestAnimationFrame(tick)
    })
    const cancel = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setDrag(null)
    addEventListener('keydown', cancel)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('keydown', cancel)
    }
  }, [dragging])

  /** 拖曳時其他站讓出的位移 */
  function shift(id: string): number {
    if (!drag) return 0
    if (id === drag.id) return drag.dy
    const i = drag.boxes.findIndex((b) => b.id === id)
    const height = drag.boxes[drag.from]!.height
    if (i > drag.from && i <= drag.to) return -height
    if (i < drag.from && i >= drag.to) return height
    return 0
  }

  if (stops.length === 0) return <p className="note">這一天還沒有地點。在下面輸入第一個想去的地方。</p>

  return (
    <>
      <ol className={`stops ${dragging ? 'dragging' : ''}`}>
        {timed.map((t, i) => {
          const { stop } = t
          const y = shift(stop.id)
          return (
            <li key={stop.id} aria-label={stop.name} className={stop.id === drag?.id ? 'held' : undefined}
              style={y ? { transform: `translateY(${y}px)` } : undefined}
              ref={(el) => {
                if (el) items.current.set(stop.id, el)
                else items.current.delete(stop.id)
              }}>
              {i > 0 && <LegRow from={stops[i - 1]!} to={stop} leg={t.leg} dayMode={day.mode} />}
              <StopCard timed={t} open={openId === stop.id} onToggle={() => setOpenId(openId === stop.id ? null : stop.id)}
                grip={
                  <button type="button" className="grip" disabled={!editable} aria-label={`移動${stop.name}，可以拖曳，或用上下鍵`}
                    ref={(el) => {
                      if (el) grips.current.set(stop.id, el)
                      else grips.current.delete(stop.id)
                    }}
                    onKeyDown={(e) => onKey(e, i)}
                    onPointerDown={(e) => onPointerDown(e, i)}
                    onPointerMove={(e) => follow(e.clientY)}
                    onPointerUp={(e) => drop(e.clientY)}
                    onPointerCancel={() => setDrag(null)}>
                    <span aria-hidden="true">⠿</span>
                  </button>
                } />
            </li>
          )
        })}
      </ol>
      <p className="sr" role="status">{said}</p>
    </>
  )
}
