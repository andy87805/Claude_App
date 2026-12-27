import { type CSSProperties, useEffect, useRef } from 'react'
import { calm } from '@/lib/motion'
import { dayLabel } from '@/lib/text'
import type { Day } from '@/lib/types'

/** current 是某一天的編號；all 是「旅程」；inside 是「旅程」裡面的一頁（打包） */
type Props = { days: Day[]; current: string | 'all' | 'inside'; onSelect(id: string): void; onAll(): void }

export function DayTabs({ days, current, onSelect, onAll }: Props) {
  const rail = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  // 「旅程」是 -1：黃色底往左滑出去
  const index = days.findIndex((d) => d.id === current)

  // 天數多時可以左右滑，選到的那天捲到中間，前後都停在整格
  useEffect(() => {
    const box = rail.current!
    const tab = box.querySelector<HTMLElement>('[aria-current]')
    const before = tab ? Math.floor((Math.round(box.clientWidth / tab.offsetWidth) - 1) / 2) : 0
    const left = tab ? tab.offsetLeft - before * tab.offsetWidth : 0
    box.scrollTo({ left, behavior: first.current || calm() ? 'auto' : 'smooth' })
    first.current = false
  }, [current])

  // 「旅程」放在會滑的那一區外面，天數才不會跑到它底下
  return (
    <nav className="days" aria-label="選擇旅程或日期">
      <button type="button" className="to-all" aria-current={index >= 0 ? undefined : current === 'all' ? 'page' : 'true'} onClick={onAll}><b>旅程</b></button>
      <div className="rail" ref={rail} style={{ '--count': days.length } as CSSProperties}>
        <i className="puck" style={{ '--i': index } as CSSProperties} />
        {days.map((d, i) => (
          <button key={d.id} type="button" aria-label={dayLabel(d.date, i)} aria-current={d.id === current ? 'date' : undefined} onClick={() => onSelect(d.id)}>
            <b>第 {i + 1} 天</b>
            <span>{Number(d.date.slice(5, 7))}/{Number(d.date.slice(8))}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}
