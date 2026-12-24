import { type CSSProperties, useEffect, useRef } from 'react'
import { calm } from '@/lib/motion'
import { dayLabel } from '@/lib/text'
import type { Day } from '@/lib/types'

/** current 是 null 時，選的是最後一格「打包」 */
type Props = { days: Day[]; current: string | null; onSelect(id: string): void; onPack(): void }

export function DayTabs({ days, current, onSelect, onPack }: Props) {
  const rail = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const index = current === null ? days.length : days.findIndex((d) => d.id === current)

  // 天數多時可以左右滑，選到的那天捲到中間
  useEffect(() => {
    const box = rail.current!
    const tab = box.querySelector<HTMLElement>('[aria-current]')
    // 「打包」固定在右邊，量不到它原本的位置，但它一定在最後
    const left = current === null ? box.scrollWidth : tab ? tab.offsetLeft + tab.offsetWidth / 2 - box.clientWidth / 2 : 0
    box.scrollTo({ left, behavior: first.current || calm() ? 'auto' : 'smooth' })
    first.current = false
  }, [current])

  return (
    <nav className="days" aria-label="選擇日期或打包">
      <div className="rail" ref={rail}>
        <i className="puck" style={{ '--i': index } as CSSProperties} />
        {days.map((d, i) => (
          <button key={d.id} type="button" aria-label={dayLabel(d.date, i)} aria-current={d.id === current ? 'date' : undefined} onClick={() => onSelect(d.id)}>
            <b>第 {i + 1} 天</b>
            <span>{Number(d.date.slice(5, 7))}/{Number(d.date.slice(8))}</span>
          </button>
        ))}
        <button type="button" className="to-pack" aria-current={current === null ? 'page' : undefined} onClick={onPack}><b>打包</b></button>
      </div>
    </nav>
  )
}
