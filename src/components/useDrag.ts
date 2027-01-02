import { useEffect, useRef, type RefObject } from 'react'

const HOLD_MS = 380 // 手指按住這麼久才算要拖，免得跟捲動和翻頁打架
const SLOP = 8 // 手指動超過這麼多就不是按住
type Held = { el: HTMLElement; day: string; x: number; y: number; dx: number; dy: number; mouse: boolean; timer: number; ghost?: HTMLElement; over?: HTMLElement }

/** 在月曆上按住行程，拖到別天。行程要有 data-id 和 data-start，日期格要有 data-day。回傳的 ref 是 true 代表剛剛在拖，不要當成翻頁 */
export function useDrag(on: boolean, onDrop: (id: string, start: string, from: string, to: string) => void): RefObject<boolean> {
  const dragged = useRef(false)
  const drop = useRef(onDrop)
  useEffect(() => { drop.current = onDrop })
  useEffect(() => {
    if (!on) return
    let held: Held | null = null
    const at = (what: string, x: number, y: number) => [...document.querySelectorAll<HTMLElement>(`main ${what}`)].find((e) => {
      const r = e.getBoundingClientRect()
      return x >= r.left && x < r.right && y >= r.top && y < r.bottom
    })
    const lift = () => {
      const h = held!
      const r = h.el.getBoundingClientRect()
      const ghost = h.el.cloneNode(true) as HTMLElement
      ghost.classList.add('ghost')
      Object.assign(ghost.style, { left: '0', top: '0', width: `${r.width}px`, height: `${r.height}px` })
      document.body.append(ghost)
      h.dx = h.x - r.left
      h.dy = h.y - r.top
      h.ghost = ghost
      h.el.classList.add('lifted')
      dragged.current = true
      navigator.vibrate?.(10)
      move(h.x, h.y)
    }
    const move = (x: number, y: number) => {
      const h = held!
      h.ghost!.style.transform = `translate(${x - h.dx}px, ${y - h.dy - (h.mouse ? 0 : 14)}px)` // 手指會擋住，往上移一點
      // 拖到上下邊緣就捲動
      const list = document.querySelector<HTMLElement>('main .weeks, main .weeklist')!
      const box = list.getBoundingClientRect()
      if (y < box.top + 40) list.scrollTop -= 8
      if (y > box.bottom - 40) list.scrollTop += 8
      const over = at('[data-day]', x, y)
      if (over === h.over) return
      h.over?.classList.remove('drop')
      over?.classList.add('drop')
      h.over = over
    }
    const end = () => {
      if (!held) return
      clearTimeout(held.timer)
      held.ghost?.remove()
      held.el.classList.remove('lifted')
      held.over?.classList.remove('drop')
      held = null
    }
    const down = (e: PointerEvent) => {
      dragged.current = false
      end()
      const target = e.target as HTMLElement
      if (!e.isPrimary || e.button !== 0 || !target.closest('main')) return
      const el = at('[data-id]', e.clientX, e.clientY)
      const day = at('[data-day]', e.clientX, e.clientY)?.dataset.day
      if (!el || !day) return
      const mouse = e.pointerType === 'mouse'
      held = { el, day, x: e.clientX, y: e.clientY, dx: 0, dy: 0, mouse, timer: mouse ? 0 : window.setTimeout(lift, HOLD_MS) }
    }
    const moved = (e: PointerEvent) => {
      if (!held || !e.isPrimary) return
      if (held.ghost) return move(e.clientX, e.clientY)
      if (Math.hypot(e.clientX - held.x, e.clientY - held.y) <= SLOP) return
      if (!held.mouse) return end()
      lift()
      move(e.clientX, e.clientY)
    }
    const up = () => {
      if (!held?.ghost) return end()
      const { el, day, over } = held
      end()
      // 放開時瀏覽器還會送一次點擊，不要打開那一天
      const stop = (e: Event) => { e.stopPropagation(); e.preventDefault() }
      document.addEventListener('click', stop, { capture: true, once: true })
      setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 60)
      const to = over?.dataset.day
      if (to && to !== day) drop.current(el.dataset.id!, el.dataset.start!, day, to)
    }
    const still = (e: Event) => { if (held?.ghost) e.preventDefault() } // 拖的時候畫面不要跟著捲
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') end() }
    document.addEventListener('pointerdown', down)
    document.addEventListener('pointermove', moved)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', end)
    document.addEventListener('touchmove', still, { passive: false })
    document.addEventListener('contextmenu', still)
    document.addEventListener('keydown', cancel)
    return () => {
      end()
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('pointermove', moved)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', end)
      document.removeEventListener('touchmove', still)
      document.removeEventListener('contextmenu', still)
      document.removeEventListener('keydown', cancel)
    }
  }, [on])
  return dragged
}
