import { type RefObject, useLayoutEffect, useRef } from 'react'
import { play, SPRING } from './motion'

/** key 改變時，整張卡翻面到新內容。內容已經是新的，翻面只是演出 */
export function useTurn<T extends HTMLElement>(key: string, delay = 0): RefObject<T | null> {
  const ref = useRef<T>(null)
  const last = useRef(key)
  useLayoutEffect(() => {
    if (last.current === key) return
    last.current = key
    const turn = ref.current && play(ref.current, [{ transform: 'perspective(900px) rotateX(-90deg)' }, { transform: 'perspective(900px) rotateX(0)' }], { duration: 460, delay, fill: 'backwards', easing: SPRING })
    return () => turn?.cancel()
  }, [key, delay])
  return ref
}
