import { type CSSProperties, useEffect, useRef } from 'react'
import { calm } from '@/lib/motion'
import { dayLabel } from '@/lib/text'
import type { Day } from '@/lib/types'

export function DayTabs({ days, current, onSelect }: { days: Day[]; current: string; onSelect(id: string): void }) {
  const rail = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const index = days.findIndex((d) => d.id === current)

  // 天數多時可以左右滑，選到的那天捲到中間
  useEffect(() => {
    const box = rail.current!
    const tab = box.querySelector<HTMLElement>('[aria-current]')
    if (tab) box.scrollTo({ left: tab.offsetLeft + tab.offsetWidth / 2 - box.clientWidth / 2, behavior: first.current || calm() ? 'auto' : 'smooth' })
    first.current = false
  }, [current])

  return (
    <nav className="days" aria-label="選擇日期">
      <div className="rail" ref={rail}>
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
