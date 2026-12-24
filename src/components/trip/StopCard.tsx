import { type ReactNode, useId, useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { Avatar } from '@/components/Avatar'
import { DraftField } from '@/components/DraftField'
import { draftKey } from '@/lib/drafts'
import { placeUrl } from '@/lib/gmaps'
import { canStamp } from '@/lib/next'
import { knownPlace } from '@/lib/places'
import { rankAt } from '@/lib/rank'
import { dayStops } from '@/lib/ops'
import { clock, type Timed } from '@/lib/schedule'
import { dayLabel, durationText, toMinutes, toTime } from '@/lib/text'
import type { StopPatch } from '@/lib/types'
import { usePause } from '@/lib/usePause'
import { useToday } from '@/lib/useToday'
import { cities } from '@/lib/weather'
import { useTripContext } from './context'
import { PlacePicker } from './PlacePicker'
import { StampButton } from './StampButton'
import { StickerPicker } from './StickerPicker'
import type { Badge } from './useBadge'

const STAYS = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720]

type Props = { timed: Timed; number: number; badge: Badge | null; open: boolean; onToggle(): void; grip: ReactNode }

export function StopCard({ timed, number, badge, open, onToggle, grip }: Props) {
  const { stop, arrive, lateBy } = timed
  const { avatars } = useTripContext()
  const panel = useId()
  return (
    <div className={`card ${open ? 'open' : ''}`}>
      {badge && <span className="badge"><Avatar memberId={badge.memberId} name={badge.name} src={avatars[badge.memberId]} size={38} /></span>}
      <div className="card-top">
        <button type="button" className="card-main" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span className="numbered" aria-hidden="true"><Sticker id={stop.sticker} size={50} /><b>{number}</b></span>
          <span className="card-name">
            <b data-testid="stop-name">{stop.name}</b>
            {!open && stop.note && <small>{stop.note}</small>}
          </span>
          {stop.stamped && <span className="ink">到過了</span>}
          <time data-testid="arrive">{clock(arrive)}</time>
          <span className="sr">{open ? '收起詳細' : '看詳細'}</span>
        </button>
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
  const { days, trip } = view
  const city = cities(days)[days.findIndex((d) => d.id === stop.dayId)]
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
      <dl>
        <div><dt>抵達</dt><dd>{clock(arrive)}</dd></div>
        <div><dt>離開</dt><dd>{clock(leave)}</dd></div>
        <div><dt>停留</dt><dd>{stop.stayMin === 0 ? '不停留' : durationText(stop.stayMin)}</dd></div>
      </dl>
      {stop.stamped ? (
        <button type="button" className="btn" disabled={!editable} aria-disabled={paused} onClick={() => !paused && update({ stamped: false })}>取消蓋章</button>
      ) : (
        canStamp(date, today) && <StampButton stop={stop} />
      )}
      <a className="btn dark" href={placeUrl(stop)} target="_blank" rel="noopener noreferrer">用 Google 地圖打開</a>
      <button type="button" className="btn" disabled={!editable} onClick={() => setPlacing(true)}>{stop.lat == null ? '在地圖上標出位置' : '改地圖上的位置'}</button>
      {placing && <PlacePicker stop={stop} near={knownPlace(city ?? trip.name, trip.tz)} onClose={() => setPlacing(false)} />}
      <div className="pair">
        <label className="field">
          <span>停留</span>
          <select value={stop.stayMin} disabled={!editable} onChange={(e) => update({ stayMin: Number(e.target.value) })}>
            {stays.map((m) => <option key={m} value={m}>{m === 0 ? '不停留' : durationText(m)}</option>)}
          </select>
        </label>
        <DraftField label="固定時間" type="time" value={stop.fixedMin === null ? '' : toTime(stop.fixedMin)} disabled={!editable}
          onCommit={(time) => update({ fixedMin: toMinutes(time) })} />
      </div>
      {stop.fixedMin !== null && (
        <button type="button" className="btn" disabled={!editable} onClick={() => update({ fixedMin: null })}>取消固定時間</button>
      )}
      <DraftField label="名稱" required value={stop.name} maxLength={40} draftKey={draftKey(view.trip.id, 'stop', stop.id, 'name')} disabled={!editable} onCommit={(name) => update({ name })} />
      <DraftField label="備註" multiline value={stop.note} maxLength={500} draftKey={draftKey(view.trip.id, 'stop', stop.id, 'note')} disabled={!editable} placeholder="例如：記得帶傘、要先訂位"
        onCommit={(note) => update({ note })} />
      <StickerPicker value={stop.sticker} disabled={!editable} onPick={(sticker) => update({ sticker })} />
      <label className="field">
        <span>移到別天</span>
        <select value="" disabled={!editable || view.days.length < 2} onChange={(e) => moveTo(e.target.value)}>
          <option value="" disabled>選日期</option>
          {view.days.map((d, i) => d.id !== stop.dayId && <option key={d.id} value={d.id}>{dayLabel(d.date, i)}</option>)}
        </select>
      </label>
      <button type="button" className="btn" disabled={!editable} onClick={remove}>刪除這個地點</button>
    </div>
  )
}
