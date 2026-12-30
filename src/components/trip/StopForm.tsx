import { type FormEvent, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Sheet } from '@/components/Sheet'
import { isComposingKey } from '@/lib/ime'
import { KINDS, slotFor } from '@/lib/kinds'
import { dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import type { MapsPlace } from '@/lib/mapsLink'
import type { ReadFlight } from '@/lib/reading'
import { guessSticker } from '@/lib/stickers'
import { dayLabel, toMinutes, toTime } from '@/lib/text'
import type { At, Kind, Stop, StopPatch } from '@/lib/types'
import { spotOf, useNear } from '@/lib/useNear'
import { useTripContext } from './context'
import { NameField } from './NameField'
import { PlacePicker } from './PlacePicker'
import { ReadButton, ReadSheet } from './ReadSheet'
import { useAddStop } from './useAddStop'

const MEMO: Kind[] = ['ticket', 'todo', 'memo']
/** 23:50 起飛、05:00 抵達是隔天 */
const between = (start: number, end: number) => (end - start + 1440) % 1440
const timeOf = (min: number | null) => (min === null ? '' : toTime(min % 1440))

type Props = {
  dayId: string
  /** 一開始選好的種類 */
  start?: Kind
  /** 有給就是修改這一班航班 */
  flight?: Stop
  /** 從訂位文字或照片讀出來的，先填好；hint 是日期旁邊的提醒 */
  draft?: ReadFlight
  hint?: string
  onClose(): void
  onAdded?(dayId: string): void
}

/** 新增行程：先選種類，再填內容。地點多一步，在地圖上選是哪一個 */
export function StopForm({ dayId, start = 'place', flight: old, draft, hint, onClose, onAdded }: Props) {
  const { view, dispatch, avatars } = useTripContext()
  const addStop = useAddStop()
  const [kind, setKind] = useState<Kind>(old ? 'flight' : start)
  const everyone = view.members.map((m) => m.id)
  const [f, setF] = useState({
    name: '', dayId, note: old?.note ?? draft?.note ?? '',
    start: timeOf(old?.fixedMin ?? draft?.start ?? null), end: old && old.fixedMin !== null && old.stayMin ? timeOf(old.fixedMin + old.stayMin) : timeOf(draft?.end ?? null),
    no: old?.flight?.no ?? draft?.no ?? '', from: old?.flight?.from ?? draft?.from ?? '', to: old?.flight?.to ?? draft?.to ?? '', code: old?.flight?.code ?? draft?.code ?? '',
    who: old?.flight?.who.length ? old.flight.who : everyone,
  })
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const [link, setLink] = useState<MapsPlace | null>(null)
  const [picking, setPicking] = useState(false)
  const [reading, setReading] = useState(false)
  const info = KINDS.find((k) => k.id === kind)!
  const flying = kind === 'flight'
  const riding = flying || kind === 'ride'
  const stops = dayStops(view, f.dayId)
  const near = useNear(f.dayId, stops) ?? null
  const name = flying ? [f.no, [f.from, f.to].map((x) => x.trim()).filter(Boolean).join('到')].map((x) => x.trim()).filter(Boolean).join(' ') : f.name.trim()
  const ok = flying ? Boolean(f.no.trim() && f.from.trim() && f.to.trim() && f.who.length) : Boolean(name)

  const text = (key: 'name' | 'no' | 'from' | 'to' | 'code', label: string, more: { maxLength: number; placeholder?: string; autoFocus?: boolean; required?: boolean }) => (
    <label className="field">
      <span>{label}</span>
      <input value={f[key]} {...more} autoComplete="off" onChange={(e) => set({ [key]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && isComposingKey(e) && e.preventDefault()} />
    </label>
  )
  const time = (key: 'start' | 'end', label: string, disabled = false) => (
    <label className="field"><span>{label}</span><input type="time" value={f[key]} disabled={disabled} onChange={(e) => set({ [key]: e.target.value })} /></label>
  )

  function save(at?: At, placeId: string | null = null) {
    const fixedMin = toMinutes(f.start)
    const end = toMinutes(f.end)
    const stayMin = riding ? (fixedMin !== null && end !== null ? between(fixedMin, end) : 0) : kind === 'place' ? 60 : 0
    const flight = flying ? { no: f.no.trim(), from: f.from.trim(), to: f.to.trim(), code: f.code.trim(), who: everyone.every((id) => f.who.includes(id)) ? [] : f.who } : undefined
    if (old) {
      const next: StopPatch = { name: name.slice(0, 40), note: f.note, fixedMin, stayMin, flight }
      const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k as keyof Stop]))) as StopPatch
      if (Object.keys(patch).length) void dispatch({ t: 'stop.update', id: old.id, patch })
      if (f.dayId !== old.dayId) void dispatch({ t: 'stop.move', id: old.id, dayId: f.dayId, rank: rankAt(stops, stops.length) })
      return onClose()
    }
    const slot = slotFor(stops, fixedMin)
    void addStop({
      t: 'stop.add', at,
      stop: { id: crypto.randomUUID(), dayId: f.dayId, rank: rankAt(stops, slot), name: name.slice(0, 40), placeId, stayMin, fixedMin, sticker: info.sticker ?? guessSticker(name), note: f.note, kind, ...(flight && { flight }) },
    })
    onClose()
    onAdded?.(f.dayId)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!ok) return
    if (kind === 'place') setPicking(true)
    else save()
  }

  if (reading) return <ReadSheet dayId={dayId} onClose={onClose} onAdded={onAdded} />
  return (
    <Sheet title={old ? '修改航班' : '新增行程'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {!old && !draft && view.family && <ReadButton onClick={() => setReading(true)} />}
        {!old && !draft && (
          <fieldset className="kinds">
            <legend>種類</legend>
            {KINDS.map((k) => <label key={k.id}><input type="radio" name="kind" checked={k.id === kind} onChange={() => setKind(k.id)} />{k.label}</label>)}
          </fieldset>
        )}
        {flying ? (
          <>
            <div className="pair">{text('no', '航班編號', { maxLength: 12, placeholder: '例如：CI 108', autoFocus: !old && !draft, required: true })}{text('code', '訂位代號（選填）', { maxLength: 12 })}</div>
            <div className="pair">{text('from', '從', { maxLength: 12, placeholder: '桃園', required: true })}{text('to', '到', { maxLength: 12, placeholder: '成田', required: true })}</div>
          </>
        ) : kind === 'place' ? (
          <NameField label="名稱" value={f.name} placeholder={info.placeholder} autoFocus link={link} onChange={(name, place) => {
            setF((now) => ({ ...now, name }))
            setLink(place)
          }} />
        ) : text('name', '名稱', { maxLength: 40, placeholder: info.placeholder, autoFocus: true, required: true })}
        <div className={riding ? 'stack' : 'pair'}>
          <label className="field">
            <span>日期</span>
            <select value={f.dayId} onChange={(e) => set({ dayId: e.target.value })}>
              {view.days.map((d, i) => <option key={d.id} value={d.id}>{dayLabel(d.date, i)}</option>)}
            </select>
          </label>
          {riding ? (
            <div className="pair">{time('start', flying ? '起飛' : '出發')}{time('end', '抵達', !f.start)}</div>
          ) : time('start', '時間（選填）')}
        </div>
        {hint && <p className="note warn">{hint}</p>}
        {flying && <p className="note">都填當地時間，照機票上寫的就對了。</p>}
        {flying && (
          <fieldset className="who-grid">
            <legend>誰搭這班</legend>
            {view.members.map((m) => (
              <label key={m.id} className="who">
                <input type="checkbox" checked={f.who.includes(m.id)} onChange={(e) => set({ who: e.target.checked ? [...f.who, m.id] : f.who.filter((id) => id !== m.id) })} />
                <Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={52} />{m.name}
              </label>
            ))}
          </fieldset>
        )}
        <label className="field">
          <span>細節（選填）</span>
          <textarea rows={3} maxLength={500} value={f.note} placeholder={MEMO.includes(kind) ? '要注意的事' : '訂位編號、集合地點、注意事項'} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <button className="btn main" disabled={!ok}>{old ? '存起來' : kind === 'place' ? '下一步：選位置' : '加入行程'}</button>
      </form>
      {picking && (
        <PlacePicker title={`要加哪一個「${name}」？`} name={name} link={link} sticker={guessSticker(name)} near={near} from={stops.map(spotOf).findLast(Boolean) ?? null} action="加入行程"
          onPick={save} onSkip={() => save()} onClose={() => setPicking(false)} />
      )}
    </Sheet>
  )
}
