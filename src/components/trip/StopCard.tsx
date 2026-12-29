import { type ReactNode, useId, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { DraftField } from '@/components/DraftField'
import { More } from '@/components/More'
import { draftKey } from '@/lib/drafts'
import { placeUrl } from '@/lib/gmaps'
import { isMemo, isPlace, isRide, kindOf, KINDS } from '@/lib/kinds'
import { canStamp } from '@/lib/next'
import { rankAt } from '@/lib/rank'
import { dayStops } from '@/lib/ops'
import { clock, type Timed } from '@/lib/schedule'
import { dayLabel, toMinutes, toTime } from '@/lib/text'
import type { Stop, StopPatch } from '@/lib/types'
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

type Props = { timed: Timed; badge: Badge | null; open: boolean; onToggle(): void; grip: ReactNode }

export function StopCard({ timed, badge, open, onToggle, grip }: Props) {
  const { stop, number } = timed
  const { avatars, dispatch, unsent } = useTripContext()
  const todo = stop.kind === 'todo'
  const lands = isRide(stop) && stop.fixedMin !== null && stop.stayMin > 0 ? stop.fixedMin + stop.stayMin : null
  const panel = useId()
  return (
    <div className={`card k-${kindOf(stop)} ${open ? 'open' : ''} ${todo && stop.stamped ? 'finished' : ''}`}>
      {badge && <span className="badge"><Avatar memberId={badge.memberId} name={badge.name} src={avatars[badge.memberId]} size={38} /></span>}
      <div className="card-top">
        <button type="button" className="card-main" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span className="numbered" aria-hidden="true"><Snap stop={stop} size={50} />{number !== null && <b>{number}</b>}</span>
          <span className="card-name">
            <b data-testid="stop-name">{stop.name}</b>
            {unsent.has(stop.id) && <small className="wait">等著送出</small>}
            {lands !== null && <small className="lands">{clock(lands)} 抵達</small>}
            {!open && stop.note && <small>{stop.note}</small>}
            {!open && stop.flight && <Riders who={stop.flight.who} size={28} />}
          </span>
          {stop.stamped && isPlace(stop) && <span className="ink">到過了</span>}
          {stop.fixedMin !== null && <time data-testid="arrive">{clock(stop.fixedMin)}</time>}
          <span className="sr">{open ? '收起詳細' : '看詳細'}</span>
        </button>
        {todo && (
          <button type="button" className="tick" aria-pressed={Boolean(stop.stamped)} aria-label={`完成${stop.name}`}
            onClick={() => dispatch({ t: 'stop.update', id: stop.id, patch: { stamped: !stop.stamped } })}><i /></button>
        )}
        {grip}
      </div>
      {open && <StopDetails id={panel} stop={stop} />}
    </div>
  )
}

/** 一站的詳細，直接在上面修改 */
export function StopDetails({ id, stop }: { id: string; stop: Stop }) {
  const { view, dispatch, connected, notify } = useTripContext()
  const update = (patch: StopPatch) => dispatch({ t: 'stop.update', id: stop.id, patch })
  const today = useToday(view.trip.tz)
  const paused = usePause(stop.stamped)
  const [placing, setPlacing] = useState(false)
  const [editing, setEditing] = useState(false)
  const place = isPlace(stop)
  const { flight } = stop
  const date = view.days.find((d) => d.id === stop.dayId)!.date

  const moveTo = (dayId: string) => {
    const there = dayStops(view, dayId)
    dispatch({ t: 'stop.move', id: stop.id, dayId, rank: rankAt(there, there.length) })
    notify(`「${stop.name}」移到第 ${view.days.findIndex((d) => d.id === dayId) + 1} 天了`)
  }

  const remove = () => {
    dispatch({ t: 'stop.remove', id: stop.id })
    notify(`「${stop.name}」刪除了，可以在「最近修改」復原`)
  }

  const move = <button type="button" className="btn" disabled={!connected} onClick={() => setPlacing(true)}>{stop.lat == null ? '在地圖上標出位置' : '改地圖上的位置'}</button>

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
          <button type="button" className="btn dark" onClick={() => setEditing(true)}>修改航班</button>
          {editing && <StopForm dayId={stop.dayId} flight={stop} onClose={() => setEditing(false)} />}
        </>
      )}
      {place && (stop.stamped ? (
        <button type="button" className="btn" aria-disabled={paused} onClick={() => !paused && update({ stamped: false })}>取消蓋章</button>
      ) : (
        canStamp(date, today) && <StampButton stop={stop} />
      ))}
      {place && <a className="btn dark" href={placeUrl(stop)} target="_blank" rel="noopener noreferrer">用 Google 地圖打開</a>}
      {place && stop.lat == null && move}
      {placing && <StopPlacer stop={stop} onClose={() => setPlacing(false)} />}
      {stop.kind === 'ride' && (
        <div className="pair">
          <DraftField label="出發" type="time" value={stop.fixedMin === null ? '' : toTime(stop.fixedMin)}
            onCommit={(time) => update({ fixedMin: toMinutes(time) })} />
          <DraftField label="抵達" type="time" value={stop.fixedMin === null || !stop.stayMin ? '' : toTime((stop.fixedMin + stop.stayMin) % 1440)} disabled={stop.fixedMin === null}
            onCommit={(time) => {
              const end = toMinutes(time)
              return update({ stayMin: end === null ? 0 : (end - stop.fixedMin! + 1440) % 1440 })
            }} />
        </div>
      )}
      {(place || isMemo(stop)) && (
        <DraftField label="時間（選填）" type="time" value={stop.fixedMin === null ? '' : toTime(stop.fixedMin)}
          onCommit={(time) => update({ fixedMin: toMinutes(time) })} />
      )}
      {stop.fixedMin !== null && !flight && (
        <button type="button" className="btn" onClick={() => update({ fixedMin: null })}>拿掉時間</button>
      )}
      {!flight && <><DraftField label="名稱" required value={stop.name} maxLength={40} draftKey={draftKey(view.trip.id, 'stop', stop.id, 'name')} onCommit={(name) => update({ name })} />
      <DraftField label="備註" multiline value={stop.note} maxLength={500} draftKey={draftKey(view.trip.id, 'stop', stop.id, 'note')} placeholder={place ? '例如：記得帶傘、要先訂位' : '訂位編號、集合地點、注意事項'}
        onCommit={(note) => update({ note })} /></>}
      <More>
        {place && stop.lat != null && move}
        {place && !stop.photo && <PhotoBox stop={stop} />}
        {place && <StickerPicker value={stop.sticker} onPick={(sticker) => update({ sticker })} />}
        <label className="field">
          <span>移到別天</span>
          <select value="" disabled={view.days.length < 2} onChange={(e) => moveTo(e.target.value)}>
            <option value="" disabled>選日期</option>
            {view.days.map((d, i) => d.id !== stop.dayId && <option key={d.id} value={d.id}>{dayLabel(d.date, i)}</option>)}
          </select>
        </label>
        <button type="button" className="btn" onClick={remove}>{place ? '刪除這個地點' : `刪除這個${KINDS.find((k) => k.id === kindOf(stop))?.label ?? '行程'}`}</button>
      </More>
    </div>
  )
}
