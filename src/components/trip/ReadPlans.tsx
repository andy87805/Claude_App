import { type FormEvent, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { isComposingKey } from '@/lib/ime'
import { KINDS } from '@/lib/kinds'
import { type Pick, planOps, WISH } from '@/lib/plans'
import { already, dayOf, type ReadPlan } from '@/lib/reading'
import { shortDate } from '@/lib/stays'
import { guessSticker } from '@/lib/stickers'
import { dayLabel, toMinutes, toTime } from '@/lib/text'
import { useTripContext } from './context'
import { useAddStop } from './useAddStop'

/** 和資料庫的上限一樣 */
const MAX_WISHES = 100
const timeOf = (p: ReadPlan) => (p.start === null ? p.part : `${toTime(p.start)}${p.end === null ? '' : ` 到 ${toTime(p.end)}`}`)

/** item 是改過的內容，加入前都只存在這裡。tick 是自己勾或取消的；沒動過的，新的就勾、已經有的不勾。to 是沒有對到日期的要放哪裡 */
type Row = { item: ReadPlan; tick?: boolean; to?: string; done?: boolean }
type Props = {
  plans: ReadPlan[]
  onAdded(dayId: string | null): void
  /** 打開修改的表單，要放在外面，不能包在讀取的表單裡 */
  onEdit(item: ReadPlan, save: (next: ReadPlan) => void): void
}

/** 讀到的行程：一天一天列出來，可以先改，不要的取消勾選，再一次加入 */
export function ReadPlans({ plans, onAdded, onEdit }: Props) {
  const { view, dispatch, notify } = useTripContext()
  const addStop = useAddStop()
  const [list, setList] = useState<Row[]>(() => plans.map((item) => ({ item })))
  const change = (at: number, patch: Partial<Row>) => setList((old) => old.map((row, i) => (i === at ? { ...row, ...patch } : row)))

  const rows = list.map(({ item, tick, done = false, ...row }, key) => {
    const day = dayOf(view.days, item)
    const to = day?.id ?? row.to ?? (item.kind === 'place' ? WISH : '')
    const old = already(view, item)
    return { key, item, day, to, old, done, on: to !== '' && (tick ?? !old) }
  })
  const picks = rows.filter((r) => r.on && !r.done)
  const groups = [...view.days.map((d, i) => ({ id: d.id, title: dayLabel(d.date, i), rows: rows.filter((r) => r.day === d) })), { id: WISH, title: '沒有對到日期', rows: rows.filter((r) => !r.day) }].filter((g) => g.rows.length)

  function add() {
    const chosen: Pick[] = picks.map(({ item, to }) => ({ item, to }))
    if ((view.wishes?.length ?? 0) + chosen.filter((p) => p.to === WISH).length > MAX_WISHES) return notify(`想去清單最多放 ${MAX_WISHES} 個`)
    for (const op of planOps(view, chosen)) void (op.t === 'stop.add' ? addStop(op) : dispatch(op))
    setList(list.map((row, i) => (picks.some((p) => p.key === i) ? { ...row, done: true } : row)))
    onAdded(chosen.find((p) => p.to !== WISH)?.to ?? null)
  }

  return (
    <section className="stack plans" aria-label="讀到的行程">
      <h3>{rows.every((r) => r.done) ? '行程都加好了' : `${plans.length} 個行程，確認好再加入`}</h3>
      {!rows.every((r) => r.done) && <p className="note">按鉛筆可以修改，不要的取消勾選。</p>}
      {groups.map((g) => (
        <div key={g.id} role="group" aria-label={g.title}>
          <h4>{g.title}</h4>
          <ul>
            {g.rows.map(({ key, item, day, to, old, done, on }) => (
              <li key={key}>
                <label>
                  <input type="checkbox" checked={done || on} disabled={done || to === ''} onChange={(e) => change(key, { tick: e.target.checked })} />
                  <Sticker id={KINDS.find((k) => k.id === item.kind)!.sticker ?? guessSticker(item.name)} size={40} />
                  <span>
                    <b>{item.name}</b>
                    {timeOf(item) && <small>{timeOf(item)}</small>}
                    {item.note && <small className="more">{item.note}</small>}
                    {!day && item.date && <small>資料上寫 {shortDate(item.date)}，不在這趟的日期裡</small>}
                    {(done || old) && <span className="tags"><i className={done ? 'paid' : old === 'differs' ? 'unpaid' : ''}>{done ? '加好了' : old === 'same' ? '已經有了' : '已經有了，但時間不一樣'}</i></span>}
                  </span>
                </label>
                {!done && (
                  <button type="button" aria-label={`修改${item.name}`} onClick={() => onEdit({ ...item, date: day?.date ?? view.days.find((d) => d.id === to)?.date ?? null }, (next) => change(key, { item: next, to: undefined }))}>
                    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                )}
                {!day && !done && (
                  <select aria-label={`${item.name}要放哪裡`} value={to} onChange={(e) => change(key, { to: e.target.value })}>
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

const TYPES = KINDS.filter((k) => k.id === 'place' || k.id === 'ride' || k.id === 'ticket') as { id: ReadPlan['kind']; label: string }[]
const PARTS: ReadPlan['part'][] = ['早上', '中午', '下午', '晚上']

/** 加入前先改讀到的一筆。按「改好了」只回到清單，還不會動到行程 */
export function EditPlan({ item, onSave, onClose }: { item: ReadPlan; onSave(next: ReadPlan): void; onClose(): void }) {
  const { view } = useTripContext()
  const [f, setF] = useState({ kind: item.kind, name: item.name, date: item.date ?? '', part: item.part, start: item.start === null ? '' : toTime(item.start), end: item.end === null ? '' : toTime(item.end), note: item.note })
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const place = f.kind === 'place'
  const ok = f.name.trim() !== '' && (place || f.date !== '')
  const time = (key: 'start' | 'end', label: string, disabled = false) => (
    <label className="field"><span>{label}</span><input type="time" value={f[key]} disabled={disabled} onChange={(e) => set({ [key]: e.target.value })} /></label>
  )
  const part = (
    <label className="field">
      <span>大概什麼時候</span>
      <select value={f.start ? '' : f.part} disabled={f.start !== ''} onChange={(e) => set({ part: e.target.value as ReadPlan['part'] })}>
        <option value="">沒寫</option>
        {PARTS.map((p) => <option key={p}>{p}</option>)}
      </select>
    </label>
  )
  function save(e: FormEvent) {
    e.preventDefault()
    if (!ok) return
    const start = toMinutes(f.start)
    onSave({ kind: f.kind, name: f.name.trim(), date: f.date || null, part: start === null ? f.part : '', start, end: start === null ? null : toMinutes(f.end), note: f.note.trim() })
    onClose()
  }
  return (
    <Sheet title="修改讀到的行程" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <fieldset className="kinds">
          <legend>種類</legend>
          {TYPES.map((k) => <label key={k.id}><input type="radio" name="read-kind" checked={k.id === f.kind} onChange={() => set({ kind: k.id })} />{k.label}</label>)}
        </fieldset>
        <label className="field">
          <span>名稱</span>
          <input value={f.name} maxLength={40} required autoComplete="off" onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && isComposingKey(e) && e.preventDefault()} />
        </label>
        <label className="field">
          <span>日期</span>
          <select value={f.date} onChange={(e) => set({ date: e.target.value })}>
            <option value="" disabled={!place}>{place ? '還沒決定，放進想去清單' : '選哪一天'}</option>
            {view.days.map((d, i) => <option key={d.id} value={d.date}>{dayLabel(d.date, i)}</option>)}
          </select>
        </label>
        {f.kind === 'ride' ? <><div className="pair">{time('start', '出發')}{time('end', '抵達', !f.start)}</div>{!f.start && part}</> : <div className="pair">{time('start', '時間（選填）')}{part}</div>}
        <label className="field">
          <span>備註（選填）</span>
          <textarea rows={3} maxLength={300} value={f.note} placeholder="訂位編號、集合地點、注意事項" onChange={(e) => set({ note: e.target.value })} />
        </label>
        {place && !f.date && <p className="note">想去清單只會記名稱，時間和備註要選了日期才會留下。</p>}
        <button className="btn main" disabled={!ok}>改好了</button>
      </form>
    </Sheet>
  )
}
