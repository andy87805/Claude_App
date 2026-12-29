import { useId, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { More } from '@/components/More'
import { placeUrl } from '@/lib/gmaps'
import { MEALS, type Night, shortDate, staysOn, stayText } from '@/lib/stays'
import { dateText, toTime } from '@/lib/text'
import type { Day } from '@/lib/types'
import { useTripContext } from './context'
import { PhotoBox, Snap } from './PhotoBox'
import { StopPlacer } from './PlacePicker'
import { StayForm } from './StayForm'

/** 2/2（二） */
const dayText = (date: string) => shortDate(date) + dateText(date).slice(-3)

type Props = { day: Day; openId: string | null; onOpen(id: string | null): void; onAdded(dayId: string): void }

/** 這一天的住宿：今天要退房的，和今晚要住的 */
export function StayTile({ day, openId, onOpen, onAdded }: Props) {
  const { view } = useTripContext()
  const title = useId()
  const [adding, setAdding] = useState(false)
  const nights = staysOn(view, day.date)
  const last = view.days.at(-1)!.id === day.id
  return (
    <section className="tile stays" aria-labelledby={title}>
      <header className="tile-head">
        <h2 id={title}>住宿</h2>
        <button type="button" className="btn" onClick={() => setAdding(true)}>新增住宿</button>
      </header>
      {nights.length > 0 && (
        <ul>
          {nights.map((n) => <StayCard key={n.stop.id} night={n} open={openId === n.stop.id} onToggle={() => onOpen(openId === n.stop.id ? null : n.stop.id)} />)}
        </ul>
      )}
      {!nights.some((n) => n.night > 0) && !last && <p className="note">今晚還沒有住宿。</p>}
      {last && nights.length === 0 && <p className="note">最後一天，不用住宿。</p>}
      {adding && <StayForm dayId={day.id} onClose={() => setAdding(false)} onAdded={onAdded} />}
    </section>
  )
}

function StayCard({ night: { stop, stay, from, to, night }, open, onToggle }: { night: Night; open: boolean; onToggle(): void }) {
  const { unsent } = useTripContext()
  const panel = useId()
  const when = night === 0 ? `今天退房${stay.outMin === null ? '' : `，${toTime(stay.outMin)} 前`}` : stay.nights === 1 ? '今晚住這裡' : `今晚住這裡，第 ${night} 晚，共 ${stay.nights} 晚`
  return (
    <li data-stop={stop.id} aria-label={stop.name}>
      <div className={`stay ${open ? 'open' : ''} ${night === 0 ? 'out' : ''}`}>
        <button type="button" className="card-main" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <Snap stop={stop} size={64} />
          <span className="card-name">
            <small>{when}</small>
            <b>{stop.name}</b>
            {unsent.has(stop.id) && <small className="wait">等著送出</small>}
            <span className="tags">
              {stay.meals && <i>{MEALS[stay.meals]}</i>}
              {stay.paid !== null && <i className={stay.paid ? 'paid' : 'unpaid'}>{stay.paid ? '已付款' : '還沒付款'}</i>}
            </span>
          </span>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="sr">{open ? '收起詳細' : '看詳細'}</span>
        </button>
        {open && <Details id={panel} night={{ stop, stay, from, to, night }} />}
      </div>
    </li>
  )
}

function Details({ id, night: { stop, stay, from, to } }: { id: string; night: Night }) {
  const { view, dispatch, connected, notify, avatars } = useTripContext()
  const [form, setForm] = useState<'edit' | 'place' | null>(null)
  const booker = [...view.members, ...(view.away ?? [])].find((m) => m.id === stay.booker)
  const move = <button type="button" className="btn" disabled={!connected} onClick={() => setForm('place')}>{stop.lat == null ? '在地圖上標出位置' : '改地圖上的位置'}</button>
  return (
    <div className="details" id={id}>
      {stop.photo && <PhotoBox stop={stop} />}
      {stay.alt && <p className="alt">{stay.alt}</p>}
      <dl aria-label={stayText(from, to, stay.nights)}>
        <div><dt>入住</dt><dd>{dayText(from)}{stop.fixedMin !== null && <small>{toTime(stop.fixedMin)} 起</small>}</dd></div>
        <div><dt>退房</dt><dd>{dayText(to)}{stay.outMin !== null && <small>{toTime(stay.outMin)} 前</small>}</dd></div>
        <div><dt>住</dt><dd>{stay.nights} 晚</dd></div>
      </dl>
      <dl className="facts">
        <div><dt>含餐</dt><dd>{stay.meals ? MEALS[stay.meals] : '還沒確認'}</dd></div>
        <div><dt>付款</dt><dd>{stay.paid === null ? '還沒確認' : stay.paid ? '已付款' : '還沒付款'}</dd></div>
        <div><dt>在哪裡訂的</dt><dd>{stay.site || '還沒填'}</dd></div>
        <div><dt>誰訂的</dt><dd>{booker ? <><Avatar memberId={booker.id} name={booker.name} src={avatars[booker.id]} size={30} />{booker.name}</> : '還沒填'}</dd></div>
      </dl>
      {stop.note && <p className="words">{stop.note}</p>}
      <div className="pair">
        <a className="btn dark" href={placeUrl(stop)} target="_blank" rel="noopener noreferrer">Google 地圖</a>
        <button type="button" className="btn" onClick={() => setForm('edit')}>修改住宿</button>
      </div>
      {stop.lat == null && move}
      <More>
        {stop.lat != null && move}
        {!stop.photo && <PhotoBox stop={stop} />}
        <button type="button" className="btn" onClick={() => {
          void dispatch({ t: 'stop.remove', id: stop.id })
          notify(`「${stop.name}」刪除了，可以在「最近修改」復原`)
        }}>刪除住宿</button>
      </More>
      {form === 'edit' && <StayForm dayId={stop.dayId} stop={stop} onClose={() => setForm(null)} />}
      {form === 'place' && <StopPlacer stop={stop} onClose={() => setForm(null)} />}
    </div>
  )
}
