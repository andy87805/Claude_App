import { useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { KINDS } from '@/lib/kinds'
import { type Pick, planOps, WISH } from '@/lib/plans'
import { already, dayOf, type ReadPlan } from '@/lib/reading'
import { shortDate } from '@/lib/stays'
import { guessSticker } from '@/lib/stickers'
import { dayLabel, toTime } from '@/lib/text'
import { useTripContext } from './context'
import { useAddStop } from './useAddStop'

/** 和資料庫的上限一樣 */
const MAX_WISHES = 100
const timeOf = (p: ReadPlan) => (p.start === null ? p.part : `${toTime(p.start)}${p.end === null ? '' : ` 到 ${toTime(p.end)}`}`)

/** 讀到的行程：一天一天列出來，先全部勾好，不要的取消，再一次加入 */
export function ReadPlans({ plans, onAdded }: { plans: ReadPlan[]; onAdded(dayId: string | null): void }) {
  const { view, dispatch, notify } = useTripContext()
  const addStop = useAddStop()
  /** 自己勾或取消的；沒動過的，新的就勾、已經有的不勾 */
  const [ticks, setTicks] = useState(new Map<ReadPlan, boolean>())
  /** 沒有對到日期的要放哪裡 */
  const [places, setPlaces] = useState(new Map<ReadPlan, string>())
  const [added, setAdded] = useState<ReadPlan[]>([])

  const rows = plans.map((item) => {
    const day = dayOf(view.days, item)
    const to = day?.id ?? places.get(item) ?? (item.kind === 'place' ? WISH : '')
    const old = already(view, item)
    return { item, day, to, old, done: added.includes(item), on: to !== '' && (ticks.get(item) ?? !old) }
  })
  const picks = rows.filter((r) => r.on && !r.done)
  const groups = [...view.days.map((d, i) => ({ id: d.id, title: dayLabel(d.date, i), rows: rows.filter((r) => r.day === d) })), { id: WISH, title: '沒有對到日期', rows: rows.filter((r) => !r.day) }].filter((g) => g.rows.length)

  function add() {
    const list: Pick[] = picks.map(({ item, to }) => ({ item, to }))
    if ((view.wishes?.length ?? 0) + list.filter((p) => p.to === WISH).length > MAX_WISHES) return notify(`想去清單最多放 ${MAX_WISHES} 個`)
    for (const op of planOps(view, list)) void (op.t === 'stop.add' ? addStop(op) : dispatch(op))
    setAdded([...added, ...list.map((p) => p.item)])
    onAdded(list.find((p) => p.to !== WISH)?.to ?? null)
  }

  return (
    <section className="stack plans" aria-label="讀到的行程">
      <h3>{rows.every((r) => r.done) ? '行程都加好了' : `${plans.length} 個行程，不要的取消勾選`}</h3>
      {groups.map((g) => (
        <div key={g.id} role="group" aria-label={g.title}>
          <h4>{g.title}</h4>
          <ul>
            {g.rows.map(({ item, day, to, old, done, on }) => (
              <li key={JSON.stringify(item)}>
                <label>
                  <input type="checkbox" checked={done || on} disabled={done || to === ''} onChange={(e) => setTicks(new Map(ticks).set(item, e.target.checked))} />
                  <Sticker id={KINDS.find((k) => k.id === item.kind)!.sticker ?? guessSticker(item.name)} size={40} />
                  <span>
                    <b>{item.name}</b>
                    {timeOf(item) && <small>{timeOf(item)}</small>}
                    {item.note && <small className="more">{item.note}</small>}
                    {!day && item.date && <small>資料上寫 {shortDate(item.date)}，不在這趟的日期裡</small>}
                    {(done || old) && <span className="tags"><i className={done ? 'paid' : old === 'differs' ? 'unpaid' : ''}>{done ? '加好了' : old === 'same' ? '已經有了' : '已經有了，但時間不一樣'}</i></span>}
                  </span>
                </label>
                {!day && !done && (
                  <select aria-label={`${item.name}要放哪裡`} value={to} onChange={(e) => setPlaces(new Map(places).set(item, e.target.value))}>
                    {item.kind === 'place' ? <option value={WISH}>放進想去清單</option> : <option value="" disabled>選哪一天</option>}
                    {view.days.map((d, i) => <option key={d.id} value={d.id}>{dayLabel(d.date, i)}</option>)}
                  </select>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!rows.every((r) => r.done) && <button type="button" className="btn main" disabled={picks.length === 0} onClick={add}>加入 {picks.length} 個行程</button>}
    </section>
  )
}
