import { DraftField } from '@/components/DraftField'
import { draftKey } from '@/lib/drafts'
import { MODE_LABEL, toMinutes, toTime } from '@/lib/text'
import type { Day, DayPatch, Mode } from '@/lib/types'
import { useTripContext } from './context'

/** 當天的標題、城市、出發時間、主要交通 */
export function DayHeader({ id, day }: { id: string; day: Day }) {
  const { view, dispatch, editable } = useTripContext()
  const update = (patch: DayPatch) => dispatch({ t: 'day.update', id: day.id, patch })
  return (
    <div className="day-head" id={id}>
      <DraftField label="當天標題" className="wide" value={day.title} maxLength={40} draftKey={draftKey(view.trip.id, 'day', day.id, 'title')} placeholder="例如：老城散步" disabled={!editable}
        onCommit={(title) => update({ title })} />
      <DraftField label="城市" value={day.city} maxLength={40} draftKey={draftKey(view.trip.id, 'day', day.id, 'city')} placeholder="例如：台南" disabled={!editable}
        onCommit={(city) => update({ city })} />
      <DraftField label="出發時間" type="time" required value={toTime(day.startMin)} disabled={!editable}
        onCommit={(time) => update({ startMin: toMinutes(time) ?? day.startMin })} />
      <label className="field">
        <span>主要交通</span>
        <select value={day.mode} disabled={!editable} onChange={(e) => update({ mode: e.target.value as Mode })}>
          {Object.entries(MODE_LABEL).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
        </select>
      </label>
    </div>
  )
}
