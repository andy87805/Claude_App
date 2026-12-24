import { useLayoutEffect, useRef, useState } from 'react'

/**
 * key 改變後的一小段時間回傳 true。
 * 按下去之後，同一個位置馬上換成別的東西時用：連點兩下，或家人剛好先按了，都不會按到新換上來的那個。
 */
export function usePause(key: unknown, ms = 900): boolean {
  const [paused, setPaused] = useState(false)
  const last = useRef(key)
  useLayoutEffect(() => {
    if (last.current === key) return
    last.current = key
    setPaused(true)
    const timer = setTimeout(() => setPaused(false), ms)
    return () => clearTimeout(timer)
  }, [key, ms])
  return paused
}
