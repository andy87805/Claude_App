import { useId, useState } from 'react'
import { legUrl } from '@/lib/gmaps'
import { isComposingKey } from '@/lib/ime'
import { durationText, MODE_LABEL } from '@/lib/text'
import type { Leg, Mode, Stop } from '@/lib/types'
import { useTripContext } from './context'

type Props = { from: Stop; to: Stop; leg: Leg | null; dayMode: Mode }

/** 兩站之間：交通方式、要多久、導航 */
export function LegRow({ from, to, leg, dayMode }: Props) {
  const { dispatch, editable } = useTripContext()
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const mode = leg?.mode ?? dayMode
  const minutes = leg?.minutes ?? null

  const save = (next: { mode?: Mode; minutes?: number | null }) =>
    dispatch({ t: 'leg.set', fromStop: from.id, toStop: to.id, mode, minutes, ...next })

  const finish = () => {
    if (draft === null || !editable) return // 離線時先留著，恢復後再按完成
    setDraft(null)
    const text = draft.trim()
    const next = text === '' ? null : Math.min(1440, Number(text))
    if (next !== minutes && (next === null || Number.isInteger(next))) save({ minutes: next })
  }

  return (
    <div className="leg">
      <select aria-label="交通方式" value={mode} disabled={!editable} onChange={(e) => save({ mode: e.target.value as Mode, minutes: null })}>
        {Object.entries(MODE_LABEL).map(([m, label]) => <option key={m} value={m}>{label}</option>)}
      </select>
      {draft === null ? (
        <button type="button" className="chip" disabled={!editable} aria-label={minutes === null ? '填入時間' : `${minutes} 分鐘，點一下修改`}
          onClick={() => setDraft(minutes === null ? '' : String(minutes))}>
          {minutes === null ? '填入時間' : durationText(minutes)}
        </button>
      ) : (
        <span className="minutes">
          <label className="sr" htmlFor={id}>從{from.name}到{to.name}要幾分鐘</label>
          <input id={id} autoFocus inputMode="numeric" value={draft} maxLength={4} enterKeyHint="done"
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={finish}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isComposingKey(e)) finish()
              if (e.key === 'Escape') setDraft(null)
            }} />
          分
        </span>
      )}
      <a className="chip" href={legUrl(from, to, mode)} target="_blank" rel="noopener noreferrer" aria-label={`導航：從${from.name}到${to.name}`}>導航</a>
    </div>
  )
}
