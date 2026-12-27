import { type CSSProperties, useEffect, useRef } from 'react'
import { calm } from '@/lib/motion'
import { dayLabel } from '@/lib/text'
import type { Day } from '@/lib/types'

/** current 是某一天的編號，或固定在兩頭的「整趟」和「打包」 */
type Props = { days: Day[]; current: string; onSelect(id: string): void; onAll(): void; onPack(): void }

export function DayTabs({ days, current, onSelect, onAll, onPack }: Props) {
  const rail = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const index = current === 'all' ? 0 : current === 'pack' ? days.length + 1 : days.findIndex((d) => d.id === current) + 1

  // 天數多時可以左右滑，選到的那天捲到中間
  useEffect(() => {
    const box = rail.current!
    const tab = box.querySelector<HTMLElement>('[aria-current]')
    // 兩頭的固定不動，量不到原本的位置，但「整趟」一定在最前、「打包」一定在最後
    const left = current === 'all' ? 0 : current === 'pack' ? box.scrollWidth : tab ? tab.offsetLeft + tab.offsetWidth / 2 - box.clientWidth / 2 : 0
    box.scrollTo({ left, behavior: first.current || calm() ? 'auto' : 'smooth' })
    first.current = false
  }, [current])

  return (
    <nav className="days" aria-label="選擇整趟、日期或打包">
      <div className="rail" ref={rail}>
        <i className={current === 'all' || current === 'pack' ? 'puck end' : 'puck'} style={{ '--i': index } as CSSProperties} />
        <button type="button" className="to-all" aria-current={current === 'all' ? 'page' : undefined} onClick={onAll}><b>整趟</b></button>
        {days.map((d, i) => (
          <button key={d.id} type="button" aria-label={dayLabel(d.date, i)} aria-current={d.id === current ? 'date' : undefined} onClick={() => onSelect(d.id)}>
            <b>第 {i + 1} 天</b>
            <span>{Number(d.date.slice(5, 7))}/{Number(d.date.slice(8))}</span>
          </button>
        ))}
        <button type="button" className="to-pack" aria-current={current === 'pack' ? 'page' : undefined} onClick={onPack}><b>打包</b></button>
      </div>
    </nav>
  )
}
