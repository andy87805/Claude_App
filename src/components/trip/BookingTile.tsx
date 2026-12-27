import { useCallback, useId, useState } from 'react'
import { clock } from '@/lib/schedule'
import { shortDate, staysOn, stayText, plusDays } from '@/lib/stays'
import type { Stop } from '@/lib/types'
import { useTripContext } from './context'
import { EditStop } from './EditStop'
import { FoldHead } from './FoldHead'
import { Snap } from './PhotoBox'
import { Riders } from './Riders'

/** 整趟訂好的航班和住宿，照日期排；還沒訂住宿的晚上也列出來。點了直接修改 */
export function BookingTile() {
  const { view } = useTripContext()
  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const close = useCallback(() => setEditId(null), [])
  const panel = useId()
  const dateOf = (s: Stop) => view.days.find((d) => d.id === s.dayId)?.date ?? ''
  const booked = view.stops
    .filter((s) => !s.deleted && (s.flight || s.stay) && dateOf(s))
    .sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || Number(Boolean(a.stay)) - Number(Boolean(b.stay)) || (a.fixedMin ?? 0) - (b.fixedMin ?? 0))
  if (booked.length === 0) return null
  const empty = view.days.slice(0, -1).filter((d) => !staysOn(view, d.date).some((n) => n.night > 0))
  return (
    <section className={open ? 'tile folds booking open' : 'tile folds booking'} aria-label="航班和住宿總覽">
      <FoldHead title="航班和住宿總覽" open={open} panel={panel} onToggle={setOpen} />
      {open && (
        <div className="stack" id={panel}>
          <ul>
            {booked.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setEditId(s.id)}>
                  <Snap stop={s} size={46} />
                  <span>
                    <b>{s.name}</b>
                    <small>{s.stay
                      ? stayText(dateOf(s), plusDays(dateOf(s), s.stay.nights), s.stay.nights)
                      : `${shortDate(dateOf(s))}${s.fixedMin === null ? '' : ` ${clock(s.fixedMin)}${s.stayMin ? ` 到 ${clock(s.fixedMin + s.stayMin)}` : ''}`}`}</small>
                    {s.flight && <Riders who={s.flight.who} size={28} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {empty.length > 0 && <p className="note warn">還沒有住宿的晚上：{empty.map((d) => shortDate(d.date)).join('、')}</p>}
        </div>
      )}
      {editId && <EditStop key={editId} id={editId} onClose={close} />}
    </section>
  )
}
