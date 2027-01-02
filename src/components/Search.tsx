'use client'
import { dayOfMonth, WEEKDAYS, weekday, type Moment } from '@/lib/dates'
import { isPast, search, timeRange, type CalEvent, type Occurrence } from '@/lib/events'
import { Sheet } from './Sheet'

type Props = { events: CalEvent[]; query: string; now: Moment; onQuery: (q: string) => void; onPick: (day: string) => void; onClose: () => void }
export function Search({ events, query, now, onQuery, onPick, onClose }: Props) {
  const { ahead, before } = search(events, query, now)
  const list = (name: string, occs: Occurrence[]) => occs.length > 0 && (
    <section className="found">
      <h3>{name}</h3>
      <div className="items day">
        {occs.slice(0, 50).map((o) => (
          <button key={`${o.event.id}${o.start}`} className={`item ${o.event.category}${isPast(o, now) ? ' past' : ''}`} onClick={() => onPick(o.start)}>
            <span className="name">{o.event.title}<small>{o.start.slice(0, 4) !== now.date.slice(0, 4) && `${o.start.slice(0, 4)}年`}{Number(o.start.slice(5, 7))}月{dayOfMonth(o.start)}日 週{WEEKDAYS[weekday(o.start)]}・{timeRange(o.event).join('–')}{o.event.note && `・${o.event.note}`}</small></span>
          </button>
        ))}
      </div>
    </section>
  )
  return (
    <Sheet label="搜尋" tall onClose={onClose}>
      <header className="bar-top"><span /><h2>搜尋</h2><button className="strong" onClick={onClose}>完成</button></header>
      <form className="field" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur() }}>
        <input type="search" aria-label="搜尋行程" placeholder="名稱或備註，例如「牙醫」" autoFocus={!query} enterKeyHint="search" value={query} onChange={(e) => onQuery(e.target.value)} />
      </form>
      {list('接下來', ahead)}
      {list('以前', before)}
      {query.trim() && !ahead.length && !before.length && <p className="empty">找不到「{query.trim()}」</p>}
    </Sheet>
  )
}
