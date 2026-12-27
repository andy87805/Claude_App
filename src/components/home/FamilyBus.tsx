import { memo } from 'react'
import { Avatar } from '@/components/Avatar'
import { CarBack, CarFront, Wheels } from '@/components/Cat'
import { Flags } from '@/components/Flags'
import type { Person, TripSummary } from '@/lib/api'
import { busOf, WINDOW } from './bus'

type Props = { people: Person[]; faces: Record<string, string>; trip?: TripSummary | undefined; when: string }

/** 貓開的家庭巴士：每個家人一個圓窗，車身的跑馬燈寫下一趟要去哪裡 */
export const FamilyBus = memo(function FamilyBus({ people, faces, trip, when }: Props) {
  const bus = busOf(people.length)
  const { box } = bus
  const view = `${box.x} ${box.y} ${box.w} ${box.h}`
  const at = (x: number, y: number) => ({ left: `${((x - box.x) / box.w) * 100}%`, top: `${((y - box.y) / box.h) * 100}%` })
  const wide = (w: number) => ({ width: `${(w / box.w) * 100}%` })
  return (
    <div className="stk cat-art bus-art" aria-hidden="true" style={{ aspectRatio: `${box.w} / ${box.h}` }}>
      <span className="beam" style={{ ...at(184, 146), ...wide(230) }} />
      <svg viewBox={view}><g className="sh"><Wheels {...bus} /></g><g className="bk"><Wheels {...bus} /></g></svg>
      <div data-body="">
        <svg viewBox={view}>
          <g className="sh"><CarBack {...bus} /></g>
          <g className="bk"><CarBack {...bus} /></g>
          <g><CarFront {...bus} /></g>
        </svg>
        {bus.windows.map(({ x, y }, i) => {
          const p = people[i]
          return (
            <span key={p?.id ?? i} className={p ? 'window' : 'window empty'} data-seat={i} data-name={p?.name} style={{ ...at(x, y), ...wide(WINDOW) }}>
              <span>{p && <Avatar memberId={p.id} name={p.name} src={faces[p.id]} size={38} />}</span>
            </span>
          )
        })}
        <div className="led" style={{ ...at(bus.left + 9, 131.5), ...wide(46 - bus.left) }}>
          {trip && <><Flags trip={trip} /><em>{trip.name}</em></>}<b>{when}</b>
        </div>
      </div>
      <svg viewBox={view}><Wheels {...bus} /></svg>
    </div>
  )
})
