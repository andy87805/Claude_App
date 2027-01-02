'use client'
import { useState } from 'react'
import { api, explain } from '@/lib/client'
import { addDays, diffDays, type Moment } from '@/lib/dates'
import { CATEGORIES, REPEATS, type Category, type Draft, type Occurrence, type Repeat } from '@/lib/events'
import { describeEvent, parseSpeech } from '@/lib/speech'
import { Sheet } from './Sheet'

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

type Props = { occ: Occurrence | null; day: string; now: Moment; onClose: () => void; onSaved: () => Promise<void> }
export function EventForm({ occ, day, now, onClose, onSaved }: Props) {
  const [d, setD] = useState<Draft>(() => {
    if (!occ) return { title: '', start_date: day, end_date: day, start_time: null, end_time: null, category: 'work', note: '', repeat: null, repeat_until: null }
    const { id: _id, skips: _skips, ...rest } = occ.event
    return { ...rest, start_date: occ.start, end_date: occ.end }
  })
  const [ask, setAsk] = useState<'save' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (o: Partial<Draft>) => { setD((was) => ({ ...was, ...o })); setError('') }

  // 直接打「下週一下午三點看牙醫」也可以，跟 Siri 用同一套規則
  const heard = occ ? null : parseSpeech(d.title, now)
  const hint = heard && heard.title !== d.title.trim() ? heard : null

  const moveStart = (start_date: string) => {
    if (start_date) set({ start_date, end_date: addDays(start_date, diffDays(d.start_date, d.end_date)) })
  }
  const moveTime = (start_time: string) => {
    if (!start_time) return
    const length = d.start_time && d.end_time && d.start_date === d.end_date ? mins(d.end_time) - mins(d.start_time) : null
    set({ start_time, ...(length !== null && { end_time: clock(Math.min(mins(start_time) + length, 1439)) }) })
  }
  const setAllDay = (on: boolean) => {
    const from = Math.min((Math.floor(mins(now.time) / 60) + 1) * 60, 22 * 60)
    set(on ? { start_time: null, end_time: null } : { start_time: clock(from), end_time: clock(from + 60) })
  }

  async function run(job: () => Promise<unknown>) {
    setBusy(true)
    try {
      await job()
      await onSaved()
      onClose()
    } catch (e) {
      setError(explain(e))
      setBusy(false)
      setAsk(null)
    }
  }
  function save(how?: 'once' | 'all') {
    const event = { ...d, title: d.title.trim() }
    if (!event.title) return setError('請輸入行程名稱。')
    if (event.end_date < event.start_date || (event.end_time && event.start_date === event.end_date && event.end_time < event.start_time!)) return setError('結束要在開始之後。')
    if (!occ) return run(() => api.save(event))
    if (occ.event.repeat && !how) return setAsk('save')
    if (how === 'once') return run(() => api.replaceOnce(event, occ.event.id, occ.start))
    // 改整個系列：把這一次移動的天數套用到系列的第一天
    const start = addDays(occ.event.start_date, diffDays(occ.start, event.start_date))
    return run(() => api.save({ ...event, start_date: start, end_date: addDays(start, diffDays(event.start_date, event.end_date)) }, occ.event.id))
  }
  function remove(how?: 'once' | 'all') {
    if (!how) return setAsk('delete')
    return run(() => api.remove(occ!.event.id, how === 'once' ? occ!.start : undefined))
  }

  return (
    <Sheet label={occ ? '修改行程' : '新增行程'} tall onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <header className="bar-top">
          <button type="button" onClick={onClose}>取消</button>
          <h2>{occ ? '修改行程' : '新增行程'}</h2>
          <button className="strong" disabled={busy}>{busy ? '儲存中' : '儲存'}</button>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        {ask && (
          <div className="ask" role="group" aria-label={ask === 'save' ? '要改哪些？' : '要刪除嗎？'}>
            <p>{!occ?.event.repeat ? '確定要刪除這個行程嗎？' : ask === 'save' ? '這是重複的行程，要改哪些？' : '這是重複的行程，要刪哪些？'}</p>
            {occ?.event.repeat && <button type="button" disabled={busy} onClick={() => (ask === 'save' ? save : remove)('once')}>只有這一次</button>}
            <button type="button" disabled={busy} className={ask === 'delete' ? 'danger' : ''} onClick={() => (ask === 'save' ? save : remove)('all')}>{occ?.event.repeat ? '全部' : '刪除'}</button>
            <button type="button" onClick={() => setAsk(null)}>先不要</button>
          </div>
        )}
        <label className="field"><span className="hide">名稱</span>
          <input className="title" value={d.title} maxLength={100} autoFocus={!occ} placeholder="名稱，或「下週一下午三點看牙醫」" enterKeyHint="done" onChange={(e) => set({ title: e.target.value })} />
        </label>
        {hint && <button type="button" className="hint" onClick={() => set(hint)}>套用：{describeEvent(hint, now.date)}</button>}
        <div className="chips" role="radiogroup" aria-label="分類">
          {(Object.keys(CATEGORIES) as Category[]).map((c) => (
            <button type="button" key={c} role="radio" aria-checked={d.category === c} className={`chip ${c}`} onClick={() => set({ category: c })}>{CATEGORIES[c]}</button>
          ))}
        </div>
        <div className="group">
          <label className="line">全天<input type="checkbox" className="switch" role="switch" checked={!d.start_time} onChange={(e) => setAllDay(e.target.checked)} /></label>
          <div className="line"><span>開始</span><span className="when">
            <input type="date" aria-label="開始日期" required value={d.start_date} onChange={(e) => moveStart(e.target.value)} />
            {d.start_time && <input type="time" aria-label="開始時間" required value={d.start_time} onChange={(e) => moveTime(e.target.value)} />}
          </span></div>
          <div className="line"><span>結束</span><span className="when">
            <input type="date" aria-label="結束日期" required min={d.start_date} value={d.end_date} onChange={(e) => e.target.value && set({ end_date: e.target.value })} />
            {d.start_time && <input type="time" aria-label="結束時間" value={d.end_time ?? ''} onChange={(e) => set({ end_time: e.target.value || null })} />}
          </span></div>
        </div>
        <div className="group">
          <label className="line">重複
            <select aria-label="重複" value={d.repeat ?? ''} onChange={(e) => set({ repeat: (e.target.value || null) as Repeat | null, repeat_until: null })}>
              <option value="">不重複</option>
              {(Object.keys(REPEATS) as Repeat[]).map((r) => <option key={r} value={r}>{REPEATS[r]}</option>)}
            </select>
          </label>
          {d.repeat && <label className="line">重複到（可不填）<input type="date" min={d.start_date} value={d.repeat_until ?? ''} onChange={(e) => set({ repeat_until: e.target.value || null })} /></label>}
        </div>
        <label className="field"><span className="hide">備註</span><textarea rows={3} maxLength={2000} placeholder="備註" value={d.note} onChange={(e) => set({ note: e.target.value })} /></label>
        {occ && !ask && <button type="button" className="delete" disabled={busy} onClick={() => remove()}>刪除行程</button>}
      </form>
    </Sheet>
  )
}
