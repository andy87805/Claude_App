import { type ReactNode, useId, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { DraftField } from '@/components/DraftField'
import { draftKey } from '@/lib/drafts'
import { placeUrl } from '@/lib/gmaps'
import { isMemo, isPlace, isRide, kindOf, KINDS } from '@/lib/kinds'
import { canStamp } from '@/lib/next'
import { rankAt } from '@/lib/rank'
import { dayStops } from '@/lib/ops'
import { clock, type Timed } from '@/lib/schedule'
import { dayLabel, durationText, toMinutes, toTime } from '@/lib/text'
import type { StopPatch } from '@/lib/types'
import { usePause } from '@/lib/usePause'
import { useToday } from '@/lib/useToday'
import { useTripContext } from './context'
import { PhotoBox, Snap } from './PhotoBox'
import { StopPlacer } from './PlacePicker'
import { Riders } from './Riders'
import { StampButton } from './StampButton'
import { StickerPicker } from './StickerPicker'
import { StopForm } from './StopForm'
import type { Badge } from './useBadge'

const STAYS = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720]

type Props = { timed: Timed; badge: Badge | null; open: boolean; onToggle(): void; grip: ReactNode }

export function StopCard({ timed, badge, open, onToggle, grip }: Props) {
  const { stop, number, arrive, leave, lateBy } = timed
  const { avatars, dispatch, editable } = useTripContext()
  const todo = stop.kind === 'todo'
  const ride = isRide(stop) && stop.fixedMin !== null && stop.stayMin > 0
  const panel = useId()
  return (
    <div className={`card k-${kindOf(stop)} ${open ? 'open' : ''} ${todo && stop.stamped ? 'finished' : ''}`}>
      {badge && <span className="badge"><Avatar memberId={badge.memberId} name={badge.name} src={avatars[badge.memberId]} size={38} /></span>}
      <div className="card-top">
        <button type="button" className="card-main" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span className="numbered" aria-hidden="true"><Snap stop={stop} size={50} />{number !== null && <b>{number}</b>}</span>
          <span className="card-name">
            <b data-testid="stop-name">{stop.name}</b>
            {ride && <small>{clock(leave)} 抵達</small>}
            {!open && stop.note && <small>{stop.note}</small>}
            {!open && stop.flight && <Riders who={stop.flight.who} size={28} />}
          </span>
          {stop.stamped && isPlace(stop) && <span className="ink">到過了</span>}
          {(arrive !== null || !isMemo(stop)) && <time data-testid="arrive">{clock(arrive)}</time>}
          <span className="sr">{open ? '收起詳細' : '看詳細'}</span>
        </button>
        {todo && (
          <button type="button" className="tick" aria-pressed={Boolean(stop.stamped)} aria-label={`完成${stop.name}`} disabled={!editable}
            onClick={() => dispatch({ t: 'stop.update', id: stop.id, patch: { stamped: !stop.stamped } })}><i /></button>
        )}
        {grip}
      </div>
      {lateBy > 0 && <p className="late">會晚到 {durationText(lateBy)}</p>}
      {open && <Details id={panel} timed={timed} />}
    </div>
  )
}

function Details({ id, timed: { stop, arrive, leave } }: { id: string; timed: Timed }) {
  const { view, dispatch, editable, notify } = useTripContext()
  const update = (patch: StopPatch) => dispatch({ t: 'stop.update', id: stop.id, patch })
  const today = useToday(view.trip.tz)
  const paused = usePause(stop.stamped)
  const [placing, setPlacing] = useState(false)
  const [editing, setEditing] = useState(false)
  const place = isPlace(stop)
  const { flight } = stop
  const { days } = view
  const date = view.days.find((d) => d.id === stop.dayId)!.date
  const stays = STAYS.includes(stop.stayMin) ? STAYS : [...STAYS, stop.stayMin].sort((a, b) => a - b)

  const moveTo = (dayId: string) => {
    const there = dayStops(view, dayId)
    dispatch({ t: 'stop.move', id: stop.id, dayId, rank: rankAt(there, there.length) })
    notify(`「${stop.name}」移到第 ${view.days.findIndex((d) => d.id === dayId) + 1} 天了`)
  }

  const remove = () => {
    dispatch({ t: 'stop.remove', id: stop.id })
    notify(`「${stop.name}」刪除了，可以在「最近修改」復原`)
  }

  return (
    <div className="details" id={id}>
      {stop.photo && <PhotoBox stop={stop} />}
      {flight && (
        <>
          <div className="boarding">
            <span><small>起飛</small><b>{flight.from}</b><strong>{clock(stop.fixedMin)}</strong></span>
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M2 13l3.5-.5L8 14l4-.5L8.5 6H11l6 6.7 3.5-.4c2.3-.2 2.3 2.6 0 3L8 17.5z" fill="currentColor" /></svg>
            <span><small>抵達</small><b>{flight.to}</b><strong>{stop.fixedMin === null || !stop.stayMin ? '—' : clock(stop.fixedMin + stop.stayMin)}</strong></span>
          </div>
          <dl><div><dt>航班</dt><dd>{flight.no}</dd></div>{flight.code && <div><dt>訂位代號</dt><dd className="code">{flight.code}</dd></div>}</dl>
          <div><p className="tag">誰搭這班</p><Riders who={flight.who} size={44} names /></div>
          {stop.note && <p className="words">{stop.note}</p>}
          <button type="button" className="btn dark" disabled={!editable} onClick={() => setEditing(true)}>修改航班</button>
          {editing && <StopForm dayId={stop.dayId} flight={stop} onClose={() => setEditing(false)} />}
        </>
      )}
      {place && <dl>
        <div><dt>抵達</dt><dd>{clock(arrive)}</dd></div>
        <div><dt>離開</dt><dd>{clock(leave)}</dd></div>
        <div><dt>停留</dt><dd>{stop.stayMin === 0 ? '不停留' : durationText(stop.stayMin)}</dd></div>
      </dl>}
      {place && (stop.stamped ? (
        <button type="button" className="btn" disabled={!editable} aria-disabled={paused} onClick={() => !paused && update({ stamped: false })}>取消蓋章</button>
      ) : (
        canStamp(date, today) && <StampButton stop={stop} />
      ))}
      {place && <>
      <a className="btn dark" href={placeUrl(stop)} target="_blank" rel="noopener noreferrer">用 Google 地圖打開</a>
      <button type="button" className="btn" disabled={!editable} onClick={() => setPlacing(true)}>{stop.lat == null ? '在地圖上標出位置' : '改地圖上的位置'}</button>
      {placing && <StopPlacer stop={stop} onClose={() => setPlacing(false)} />}
      </>}
      {stop.kind === 'ride' && (
        <div className="pair">
          <DraftField label="出發" type="time" value={stop.fixedMin === null ? '' : toTime(stop.fixedMin)} disabled={!editable}
            onCommit={(time) => update({ fixedMin: toMinutes(time) })} />
          <DraftField label="抵達" type="time" value={stop.fixedMin === null || !stop.stayMin ? '' : toTime((stop.fixedMin + stop.stayMin) % 1440)} disabled={!editable || stop.fixedMin === null}
            onCommit={(time) => update({ stayMin: (toMinutes(time)! - stop.fixedMin! + 1440) % 1440 })} />
        </div>
      )}
      {isMemo(stop) && (
        <DraftField label="時間（選填）" type="time" value={stop.fixedMin === null ? '' : toTime(stop.fixedMin)} disabled={!editable}
          onCommit={(time) => update({ fixedMin: toMinutes(time) })} />
      )}
      {place && <div className="pair">
        <label className="field">
          <span>停留</span>
          <select value={stop.stayMin} disabled={!editable} onChange={(e) => update({ stayMin: Number(e.target.value) })}>
            {stays.map((m) => <option key={m} value={m}>{m === 0 ? '不停留' : durationText(m)}</option>)}
          </select>
        </label>
        <DraftField label="固定時間" type="time" value={stop.fixedMin === null ? '' : toTime(stop.fixedMin)} disabled={!editable}
          onCommit={(time) => update({ fixedMin: toMinutes(time) })} />
      </div>}
      {stop.fixedMin !== null && !flight && (
        <button type="button" className="btn" disabled={!editable} onClick={() => update({ fixedMin: null })}>{place ? '取消固定時間' : '拿掉時間'}</button>
      )}
      {!flight && <><DraftField label="名稱" required value={stop.name} maxLength={40} draftKey={draftKey(view.trip.id, 'stop', stop.id, 'name')} disabled={!editable} onCommit={(name) => update({ name })} />
      <DraftField label="備註" multiline value={stop.note} maxLength={500} draftKey={draftKey(view.trip.id, 'stop', stop.id, 'note')} disabled={!editable} placeholder={place ? '例如：記得帶傘、要先訂位' : '訂位編號、集合地點、注意事項'}
        onCommit={(note) => update({ note })} /></>}
      {place && !stop.photo && <PhotoBox stop={stop} />}
      {place && <StickerPicker value={stop.sticker} disabled={!editable} onPick={(sticker) => update({ sticker })} />}
      <label className="field">
        <span>移到別天</span>
        <select value="" disabled={!editable || view.days.length < 2} onChange={(e) => moveTo(e.target.value)}>
          <option value="" disabled>選日期</option>
          {view.days.map((d, i) => d.id !== stop.dayId && <option key={d.id} value={d.id}>{dayLabel(d.date, i)}</option>)}
        </select>
      </label>
      <button type="button" className="btn" disabled={!editable} onClick={remove}>{place ? '刪除這個地點' : `刪除這個${KINDS.find((k) => k.id === kindOf(stop))?.label ?? '行程'}`}</button>
    </div>
  )
}
