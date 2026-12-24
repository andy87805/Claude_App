import { type RefObject, useLayoutEffect, useMemo, useRef } from 'react'
import { play, SPRING } from './motion'

const MS = 420

type Glide = {
  /** 記下每一站現在看起來的位置，下一次重畫後從這裡滑過去（拖曳放開時用） */
  capture(): void
  /** 立刻停在最後的位置 */
  stop(): void
}

/**
 * 順序改變時，每一站從原本的位置滑到新位置。list 底下每一站要有 data-stop，list 要是定位的容器。
 * 播到一半又改變時，從畫面上當下的位置接著滑。paused（正在拖曳）時只記位置、不播。
 */
export function useGlide(list: RefObject<HTMLElement | null>, orderKey: string, paused: boolean): Glide {
  const tops = useRef<Map<string, number> | null>(null)
  const captured = useRef<Map<string, number> | null>(null)
  const lastKey = useRef(orderKey)
  const running = useRef(new Set<Animation>())

  const glide = useMemo<Glide>(() => {
    const stop = () => {
      running.current.forEach((a) => a.cancel())
      running.current.clear()
    }
    const capture = () => {
      const box = list.current?.getBoundingClientRect()
      if (box) captured.current = new Map(rows(list.current!).map((el) => [el.dataset.stop!, el.getBoundingClientRect().top - box.top]))
    }
    return { capture, stop }
  }, [list])

  useLayoutEffect(() => {
    if (!list.current) {
      tops.current = null
      return
    }
    const items = rows(list.current)
    const before = captured.current ?? tops.current
    const changed = captured.current !== null || lastKey.current !== orderKey
    if (before && changed && !paused) {
      // 還在滑的站，從它現在的位置接下去
      const offset = new Map(captured.current ? [] : items.map((el) => [el, new DOMMatrix(getComputedStyle(el).transform).m42]))
      glide.stop()
      for (const el of items) {
        const old = before.get(el.dataset.stop!)
        const dy = old === undefined ? 0 : old + (offset.get(el) ?? 0) - el.offsetTop
        const animation =
          old === undefined
            ? play(el, [{ transform: 'scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: MS, easing: SPRING })
            : Math.abs(dy) > 1
              ? play(el, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MS, easing: 'cubic-bezier(.2,1.2,.3,1)' })
              : null
        if (!animation) continue
        running.current.add(animation)
        animation.onfinish = () => running.current.delete(animation)
      }
    }
    captured.current = null
    lastKey.current = orderKey
    tops.current = new Map(items.map((el) => [el.dataset.stop!, el.offsetTop]))
  })

  return glide
}

const rows = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[data-stop]')]
