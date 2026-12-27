import { useCallback, useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { type DayRow, type Segment, segments } from '@/lib/overview'
import { clock } from '@/lib/schedule'
import { shortDate } from '@/lib/stays'
import type { Day } from '@/lib/types'
import { useTripContext } from './context'
import { EditStop } from './EditStop'
import { Snap } from './PhotoBox'
import { StopForm } from './StopForm'

/** 一天最多列幾項，其他的點進去看 */
const MOST = 4

const GO = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>

/** 每一天，照當晚的住宿分段。缺什麼直接寫在那個位置。點日期到那一天，點住宿、航班或地點直接修改 */
export function TripDays({ onPick }: { onPick(dayId: string): void }) {
  const { view } = useTripContext()
  const [ride, setRide] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const close = useCallback(() => setEditId(null), [])
  return (
    <section className="bases" aria-label="每一天">
      {segments(view).map((g) => (
        <div key={g.days[0]!.day.id}>
          {g.move && (
            <div className="move">
              <span>這天要換住宿，還沒排怎麼去</span>
              <button type="button" className="btn" aria-label={`加 ${shortDate(g.days[0]!.day.date)} 的交通`} onClick={() => setRide(g.days[0]!.day.id)}>加交通</button>
            </div>
          )}
          <Base segment={g} onPick={onPick} onEdit={setEditId} />
        </div>
      ))}
      {ride && <StopForm dayId={ride} start="ride" onClose={() => setRide(null)} />}
      {editId && <EditStop key={editId} id={editId} onClose={close} />}
    </section>
  )
}

type Taps = { onPick(dayId: string): void; onEdit(stopId: string): void }

function Base({ segment: { stays, title, home, days }, onPick, onEdit }: { segment: Segment } & Taps) {
  const [first, last] = [days[0]!.day.date, days.at(-1)!.day.date]
  return (
    <section className={stays.length ? 'base' : home ? 'base home' : 'base none'}>
      {stays.length ? stays.map(({ stop, stay, from, to }) => (
        <header key={stop.id}>
          <button type="button" onClick={() => onEdit(stop.id)}>
            <Snap stop={stop} size={50} />
            <span className="base-name">
              <b>{stop.name}</b><small>{shortDate(from)} 到 {shortDate(to)}，{stay.nights} 晚</small>
              {!stay.paid && <em>{stay.paid === null ? '付款未確認' : '還沒付款'}</em>}
            </span>
            {GO}
            <span className="sr">修改</span>
          </button>
        </header>
      )) : (
        <header>
          <Sticker id={home ? 'airport' : 'hotel'} size={50} />
          <span className="base-name"><b>{title}</b><small>{first === last ? shortDate(first) : `${shortDate(first)} 到 ${shortDate(last)}`}</small></span>
        </header>
      )}
      {days.map((d) => <Row key={d.day.id} row={d} onPick={onPick} onEdit={onEdit} />)}
    </section>
  )
}

/** 2/3 三，第 2 天 */
export const DateBlock = ({ day, index }: { day: Day; index: number }) => (
  <span className="date"><b>{shortDate(day.date)}<i>{'日一二三四五六'[new Date(`${day.date}T00:00:00Z`).getUTCDay()]}</i></b> <small>第 {index + 1} 天</small></span>
)

function Row({ row: { day, index, stops }, onPick, onEdit }: { row: DayRow } & Taps) {
  return (
    <div className="dayrow">
      <button type="button" className="to-day" onClick={() => onPick(day.id)}><DateBlock day={day} index={index} /></button>
      <div className="items">
        {day.title && <strong>{day.title}</strong>}
        {stops.slice(0, stops.length > MOST ? MOST - 1 : MOST).map((s) => (
          <button type="button" key={s.id} onClick={() => onEdit(s.id)}>
            <Sticker id={s.sticker} size={30} /><span>{s.name}</span>{s.fixedMin !== null && <time>{clock(s.fixedMin)}</time>}
            <span className="sr">修改</span>
          </button>
        ))}
        {stops.length > MOST && <small>還有 {stops.length - MOST + 1} 個</small>}
        {stops.length === 0 && <span className="void">還沒排</span>}
      </div>
      {GO}
    </div>
  )
}
