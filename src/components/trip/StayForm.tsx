import { type FormEvent, useId, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { isComposingKey } from '@/lib/ime'
import type { MapsPlace } from '@/lib/mapsLink'
import { rankAt } from '@/lib/rank'
import type { ReadStay } from '@/lib/reading'
import { MEALS, nightChoices, plusDays, shortDate } from '@/lib/stays'
import { dayLabel, toMinutes, toTime } from '@/lib/text'
import type { At, Meals, Stay, Stop, StopPatch } from '@/lib/types'
import { useNear } from '@/lib/useNear'
import { useTripContext } from './context'
import { NameField } from './NameField'
import { PlacePicker } from './PlacePicker'
import { ReadButton, ReadSheet } from './ReadSheet'
import { useAddStop } from './useAddStop'

const SITES = ['Booking.com', 'Trip.com', 'Agoda', '樂天旅遊', '飯店官網']
const timeOf = (min: number | null | undefined) => (min == null ? '' : toTime(min))

type Props = {
  dayId: string
  stop?: Stop
  /** 從訂位文字或照片讀出來的，先填好；hint 是日期旁邊的提醒 */
  draft?: ReadStay
  hint?: string
  onClose(): void
  onAdded?(dayId: string): void
}

/** 新增或修改住宿。只填一次，入住到退房的每一天都會出現 */
export function StayForm({ dayId, stop: old, draft, hint, onClose, onAdded }: Props) {
  const { view, dispatch } = useTripContext()
  const addStop = useAddStop()
  const sites = useId()
  const paid = old?.stay ? old.stay.paid : draft?.paid
  const [f, setF] = useState({
    name: old?.name ?? draft?.name ?? '', alt: old?.stay?.alt ?? draft?.alt ?? '', dayId, nights: old?.stay?.nights ?? draft?.nights ?? 1,
    inTime: timeOf(old ? old.fixedMin : draft?.start), outTime: timeOf(old ? old.stay?.outMin : draft?.end),
    meals: (old ? old.stay?.meals : draft?.meals) ?? '', paid: paid == null ? '' : String(paid), site: old?.stay?.site ?? draft?.site ?? '', booker: old?.stay?.booker ?? '', note: old?.note ?? draft?.note ?? '',
  })
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const [link, setLink] = useState<MapsPlace | null>(null)
  const [picking, setPicking] = useState(false)
  const [reading, setReading] = useState(false)
  const near = useNear(f.dayId, view.stops.filter((s) => s.dayId === f.dayId && !s.deleted)) ?? null
  const name = f.name.trim()
  const date = view.days.find((d) => d.id === f.dayId)!.date
  const choices = nightChoices(view.days, f.dayId, old && f.dayId === old.dayId ? old.stay!.nights : 1)
  const nights = choices.includes(f.nights) ? f.nights : choices.at(-1)!
  const people = [...view.members, ...(view.away ?? [])]

  function save(at?: At, placeId: string | null = null) {
    const fixedMin = toMinutes(f.inTime)
    const stay: Stay = { nights, outMin: toMinutes(f.outTime), meals: (f.meals || null) as Meals | null, paid: f.paid === '' ? null : f.paid === 'true', site: f.site.trim(), booker: f.booker || null, alt: f.alt.trim() }
    if (old) {
      const sameStay = (Object.keys(stay) as (keyof Stay)[]).every((k) => stay[k] === old.stay![k])
      const patch: StopPatch = { ...(name !== old.name && { name }), ...(f.note !== old.note && { note: f.note }), ...(fixedMin !== old.fixedMin && { fixedMin }), ...(!sameStay && { stay }) }
      if (Object.keys(patch).length) void dispatch({ t: 'stop.update', id: old.id, patch })
      if (f.dayId !== old.dayId) void dispatch({ t: 'stop.move', id: old.id, dayId: f.dayId, rank: old.rank })
      return onClose()
    }
    void addStop({ t: 'stop.add', at, stop: { id: crypto.randomUUID(), dayId: f.dayId, rank: rankAt([], 0), name, placeId, stayMin: 0, fixedMin, sticker: 'hotel', note: f.note, kind: 'stay', stay } })
    onClose()
    onAdded?.(f.dayId)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name) return
    if (old) save()
    else setPicking(true)
  }
  const text = (key: 'name' | 'alt' | 'site', label: string, more: object) => (
    <label className="field">
      <span>{label}</span>
      <input value={f[key]} autoComplete="off" {...more} onChange={(e) => set({ [key]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && isComposingKey(e) && e.preventDefault()} />
    </label>
  )

  if (reading) return <ReadSheet dayId={dayId} onClose={onClose} onAdded={onAdded} />
  return (
    <Sheet title={old ? '修改住宿' : '新增住宿'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {!old && !draft && view.family && <ReadButton onClick={() => setReading(true)} />}
        {old ? text('name', '飯店名稱', { maxLength: 40, required: true }) : (
          <NameField label="飯店名稱" value={f.name} placeholder="例如：上野東誠飯店" autoFocus={!draft} link={link} onChange={(name, place) => {
            setF((now) => ({ ...now, name }))
            setLink(place)
          }} />
        )}
        {text('alt', '當地名稱（選填）', { maxLength: 60, placeholder: '日文或英文，給司機看、查地圖更準' })}
        {hint && <p className="note warn">{hint}</p>}
        <div className="pair">
          <label className="field">
            <span>入住日期</span>
            <select value={f.dayId} onChange={(e) => set({ dayId: e.target.value })}>
              {view.days.map((d, i) => <option key={d.id} value={d.id}>{dayLabel(d.date, i)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>住幾晚</span>
            <select value={nights} onChange={(e) => set({ nights: Number(e.target.value) })}>
              {choices.map((n) => <option key={n} value={n}>{n} 晚（{shortDate(plusDays(date, n))} 退房）</option>)}
            </select>
          </label>
          <label className="field"><span>入住時間（選填）</span><input type="time" value={f.inTime} onChange={(e) => set({ inTime: e.target.value })} /></label>
          <label className="field"><span>退房時間（選填）</span><input type="time" value={f.outTime} onChange={(e) => set({ outTime: e.target.value })} /></label>
          <label className="field">
            <span>含餐</span>
            <select value={f.meals} onChange={(e) => set({ meals: e.target.value as Meals | '' })}>
              <option value="">還沒確認</option>
              {Object.entries(MEALS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>付款</span>
            <select value={f.paid} onChange={(e) => set({ paid: e.target.value })}>
              <option value="">還沒確認</option>
              <option value="true">已付款</option>
              <option value="false">還沒付款</option>
            </select>
          </label>
          {text('site', '在哪裡訂的', { maxLength: 40, list: sites, placeholder: '例如：Booking.com' })}
          <label className="field">
            <span>誰訂的</span>
            <select value={f.booker} onChange={(e) => set({ booker: e.target.value })}>
              <option value="">還沒填</option>
              {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        </div>
        <datalist id={sites}>{SITES.map((s) => <option key={s} value={s} />)}</datalist>
        <label className="field">
          <span>細節（選填）</span>
          <textarea rows={3} maxLength={500} value={f.note} placeholder="訂單編號、電話、房型、注意事項" onChange={(e) => set({ note: e.target.value })} />
        </label>
        <button className="btn main" disabled={!name}>{old ? '存起來' : '下一步：選位置'}</button>
      </form>
      {picking && (
        <PlacePicker title={`「${name}」在哪裡？`} name={f.alt.trim() || name} link={link} sticker="hotel" near={near} action="加入住宿" onPick={save} onSkip={() => save()} onClose={() => setPicking(false)} />
      )}
    </Sheet>
  )
}
