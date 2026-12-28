import { useLayoutEffect, useRef } from 'react'
import { calm } from '@/lib/motion'

/** 一格的高度，和 .dial label 一樣 */
const ROW = 44

/** 上下滑著選的滾輪，停在中間的就是選到的。也可以用點的，或用鍵盤的上下鍵 */
export function Dial({ label, name, options, value, show, onChange }: { label: string; name: string; options: number[]; value: number; show: (option: number) => string; onChange: (option: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  // 打開時停在原本選的；之後由手指決定位置
  const start = useRef(options.indexOf(value))
  useLayoutEffect(() => {
    box.current!.scrollTop = start.current * ROW
  }, [])

  function scrolled() {
    const now = options[Math.min(options.length - 1, Math.max(0, Math.round(box.current!.scrollTop / ROW)))]!
    if (now !== value) onChange(now)
  }
  return (
    <div ref={box} className="dial" role="radiogroup" aria-label={label} onScroll={scrolled}>
      {options.map((option, i) => (
        <label key={option}>
          <input type="radio" name={name} checked={option === value} onChange={() => box.current!.scrollTo({ top: i * ROW, behavior: calm() ? 'auto' : 'smooth' })} />
          {show(option)}
        </label>
      ))}
    </div>
  )
}
