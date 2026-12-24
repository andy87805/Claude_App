import { useEffect, useRef } from 'react'
import { dayLabel } from '@/lib/text'
import type { Day } from '@/lib/types'

export function DayTabs({ days, current, onSelect }: { days: Day[]; current: string; onSelect(id: string): void }) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // 新版瀏覽器的 scrollIntoView 會回傳 Promise，不能直接當成 effect 的回傳值
    void active.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [current])
  return (
    <nav className="tabs" aria-label="選擇日期">
      {days.map((d, i) => (
        <button key={d.id} ref={d.id === current ? active : undefined} type="button" className="tab"
          aria-label={dayLabel(d.date, i)} aria-current={d.id === current ? 'date' : undefined} onClick={() => onSelect(d.id)}>
          <b>第 {i + 1} 天</b>
          <span>{Number(d.date.slice(5, 7))}/{Number(d.date.slice(8))}</span>
        </button>
      ))}
    </nav>
  )
}
