import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import type { Timed } from '@/lib/schedule'
import type { Day, Stop } from '@/lib/types'
import { useGlide } from '@/lib/useGlide'
import { useTripContext } from './context'
import { LegRow } from './LegRow'
import { StopCard } from './StopCard'
import type { Badge } from './useBadge'

type Drag = {
  id: string
  /** 開始拖曳時每一站在頁面上的位置 */
  boxes: { id: string; top: number; height: number }[]
  from: number
  startY: number
  clientY: number
  dy: number
  to: number
  /** 開始拖曳時網頁的高度。拖著的卡片會把網頁撐長，自動捲動不能超過原本的底 */
  pageHeight: number
}

/** 靠近螢幕上下緣時自動捲動 */
const EDGE = 90

type Props = { day: Day; stops: Stop[]; timed: Timed[]; openId: string | null; onOpen(id: string | null): void; badge: Badge | null }

export function StopList({ day, stops, timed, openId, onOpen, badge }: Props) {
  const { view, dispatch, editable } = useTripContext()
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
  const pointerId = useRef(-1)

  const list = useRef<HTMLOListElement>(null)
  // 用鍵盤移動後，瀏覽器會讓把手失去焦點，要放回來
  const orderKey = stops.map((s) => s.id).join()
  const glide = useGlide(list, orderKey, drag !== null)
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

  function onPointerDown(e: ReactPointerEvent, index: number) {
    if (!editable || e.button !== 0 || held.current) return
    pointerId.current = e.pointerId
    const id = stops[index]!.id
    const seen = items.current.get(id)!.getBoundingClientRect().top
    glide.stop() // 還在滑動時量到的位置不準
    // 滑到一半就被抓住的卡片留在手指下，不要跳走
    const ahead = seen - items.current.get(id)!.getBoundingClientRect().top
    const boxes = stops.map((s) => {
      const box = items.current.get(s.id)!.getBoundingClientRect()
      return { id: s.id, top: box.top + scrollY, height: box.height }
    })
    setDrag({ id, boxes, from: index, startY: e.clientY + scrollY - ahead, clientY: e.clientY, dy: ahead, to: index, pageHeight: document.documentElement.scrollHeight })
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
    glide.capture()
    setDrag(null)
    if (drag.to === drag.from) return
    // 拖曳期間家人可能改過順序，所以用「放在誰的後面」決定位置
    const before = drag.boxes.filter((b) => b.id !== drag.id)[drag.to - 1]?.id
    const rest = stops.filter((s) => s.id !== drag.id)
    const at = rest.findIndex((s) => s.id === before)
    move(drag.id, before === undefined ? 0 : at === -1 ? Math.min(drag.to, rest.length) : at + 1)
  }

  // 正在拖的地點被家人刪除或移到別天
  const lost = drag !== null && !stops.some((s) => s.id === drag.id)
  useEffect(() => {
    if (lost) setDrag(null)
  }, [lost])

  const dragging = drag !== null
  const onDrop = useRef(drop)
  onDrop.current = drop
  useEffect(() => {
    if (!dragging) return
    let frame = requestAnimationFrame(function tick() {
      const y = held.current?.clientY ?? innerHeight / 2
      const speed = y < EDGE ? (y - EDGE) / 6 : y > innerHeight - EDGE ? (y - innerHeight + EDGE) / 6 : 0
      const atBottom = scrollY + innerHeight >= (held.current?.pageHeight ?? 0)
      if (speed && !(speed > 0 && atBottom)) {
        scrollBy(0, speed)
        follow(y)
      }
      frame = requestAnimationFrame(tick)
    })
    // 在整個視窗上聽，因為家人的修改可能讓把手在拖曳途中被移走
    const mine = (run: (e: PointerEvent) => void) => (e: PointerEvent) => {
      if (e.pointerId === pointerId.current) run(e)
    }
    const move = mine((e) => (e.pointerType === 'mouse' && e.buttons === 0 ? setDrag(null) : follow(e.clientY)))
    const up = mine((e) => onDrop.current(e.clientY))
    const stop = mine(() => setDrag(null))
    const cancel = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setDrag(null)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', stop)
    addEventListener('keydown', cancel)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', stop)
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
      <ol ref={list} className={`stops ${dragging ? 'dragging' : ''}`}>
        {timed.map((t, i) => {
          const { stop } = t
          const y = shift(stop.id)
          return (
            <li key={stop.id} data-stop={stop.id} aria-label={stop.name} className={stop.id === drag?.id ? 'held' : undefined}
              style={y ? { transform: `translateY(${y}px)` } : undefined}
              ref={(el) => {
                if (el) items.current.set(stop.id, el)
                else items.current.delete(stop.id)
              }}>
              {i > 0 && <LegRow key={`${stops[i - 1]!.id}:${stop.id}`} from={stops[i - 1]!} to={stop} leg={t.leg} dayMode={day.mode} />}
              <StopCard timed={t} number={i + 1} badge={badge?.stopId === stop.id ? badge : null} open={openId === stop.id} onToggle={() => onOpen(openId === stop.id ? null : stop.id)}
                grip={
                  <button type="button" className="grip" disabled={!editable} aria-label={`移動${stop.name}，可以拖曳，或用上下鍵`}
                    ref={(el) => {
                      if (el) grips.current.set(stop.id, el)
                      else grips.current.delete(stop.id)
                    }}
                    onKeyDown={(e) => onKey(e, i)}
                    onPointerDown={(e) => onPointerDown(e, i)}>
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
