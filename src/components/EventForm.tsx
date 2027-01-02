'use client'
import { useEffect, useRef, useState } from 'react'
import { api, explain } from '@/lib/client'
import { addDays, dayOfMonth, diffDays, firstOn, WEEKDAYS, weekday, type Moment } from '@/lib/dates'
import { CATEGORIES, moveSeries, REMIND, REMINDERS, timeRange, type Category, type Draft, type Occurrence, type Repeat } from '@/lib/events'
import { describeEvent, parseSpeech } from '@/lib/speech'
import { PushSwitch } from './PushSwitch'
import { Sheet } from './Sheet'

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const sayDay = (d: string) => `${Number(d.slice(5, 7))}月${dayOfMonth(d)}日 週${WEEKDAYS[weekday(d)]}`
const REPEATS = { day: '每天', week: '每週', week2: '每兩週', month: '每月', year: '每年' }

/** 結束在隔天，而且時間比開始早，例如 23:00 到 01:00 */
const overnight = (e: Draft) => !!e.end_time && diffDays(e.start_date, e.end_date) === 1 && e.end_time < e.start_time!

/** 問一句再繼續。出現時捲到看得見的地方 */
function Ask({ text, children }: { text: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current!.scrollIntoView({ block: 'center' }) }, [text])
  return <div className="ask" role="group" aria-label={text} ref={ref}><p>{text}</p>{children}</div>
}

export type Saved = { text: string; day?: string }
type Props = { occ: Occurrence | null; day: string; now: Moment; onClose: () => void; onSaved: (done: Saved) => Promise<void> }
export function EventForm({ occ, day, now, onClose, onSaved }: Props) {
  const [first] = useState<Draft>(() => {
    if (!occ) return { title: '', start_date: day, end_date: day, start_time: null, end_time: null, category: 'work', note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: null }
    const { id: _id, skips: _skips, ...e } = occ.event
    return { ...e, start_date: occ.start, end_date: occ.end, repeat_every: e.repeat_every ?? 1, repeat_days: e.repeat === 'week' ? e.repeat_days ?? [weekday(occ.start)] : null, remind: e.remind ?? null }
  })
  const [d, setD] = useState(first)
  const [ask, setAsk] = useState<'save' | 'delete' | 'leave' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [timed, setTimed] = useState(false) // 自己改過日期或時間，就不再用句子裡的蓋掉
  const [picked, setPicked] = useState(false) // 自己選過分類
  const [literal, setLiteral] = useState(false) // 名稱就照打的字，不要解讀
  // 結束時間比開始早，自動算成隔天的
  const rolled = useRef(overnight(first))
  const problem = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (error) problem.current?.scrollIntoView({ block: 'center' }) }, [error])
  // 直接打「下週一下午三點看牙醫」也可以，跟 Siri 用同一套規則
  const heard = occ || literal ? null : parseSpeech(d.title, now, d.start_date)
  const hint = heard && heard.title !== d.title.trim() ? heard : null
  const filled = (h: Draft): Draft => ({
    ...d, title: h.title, start_date: h.start_date, end_date: h.end_date,
    ...((h.start_time || !timed) && { start_time: h.start_time, end_time: h.end_time, remind: h.remind }),
    ...(h.repeat && { repeat: h.repeat, repeat_every: h.repeat_every, repeat_days: h.repeat_days }),
    ...(!picked && { category: h.category }),
  })
  // 畫面上的欄位直接顯示聽懂的結果；動了其他欄位或按「完成」，就以這個結果為準
  const v = hint && !timed ? filled(hint) : d
  const set = (o: Partial<Draft>) => { setD({ ...v, ...o }); setError('') }
  const setWhen = (o: Partial<Draft>) => { setTimed(true); set(o) }
  const apply = (e: Draft) => { rolled.current = overnight(e); setD(e); setError('') }

  const moveStart = (start_date: string) => {
    if (!start_date) return
    const repeat_days = v.repeat_days && [...new Set(v.repeat_days.map((n) => (n === weekday(v.start_date) ? weekday(start_date) : n)))].sort()
    setWhen({ start_date, end_date: addDays(start_date, diffDays(v.start_date, v.end_date)), repeat_days })
  }
  const moveTime = (start_time: string) => {
    if (v !== d) rolled.current = overnight(v)
    if (!start_time) return
    if (!v.start_time || !v.end_time) return setWhen({ start_time })
    // 整段一起移動，長度不變；移過半夜就算隔天
    const was = diffDays(v.start_date, v.end_date)
    const end = mins(start_time) + was * 1440 + mins(v.end_time) - mins(v.start_time)
    const span = Math.floor(end / 1440)
    if (was === 0 && span === 1) rolled.current = true
    setWhen({ start_time, end_time: clock(end), end_date: addDays(v.start_date, span) })
  }
  const moveEnd = (end_time: string) => {
    if (v !== d) rolled.current = overnight(v)
    const early = !!end_time && end_time < v.start_time!
    const same = v.end_date === v.start_date
    if (same && early) rolled.current = true
    const back = rolled.current && !early
    if (back) rolled.current = false
    setWhen({ end_time: end_time || null, ...(same && early && { end_date: addDays(v.start_date, 1) }), ...(back && { end_date: v.start_date }) })
  }
  const setAllDay = (on: boolean) => {
    const from = Math.min((Math.floor(mins(now.time) / 60) + 1) * 60, 22 * 60)
    if (v !== d) rolled.current = overnight(v)
    const end_date = rolled.current ? v.start_date : v.end_date
    rolled.current = false
    setWhen(on ? { start_time: null, end_time: null, end_date, remind: null } : { start_time: clock(from), end_time: clock(from + 60), remind: REMIND })
  }
  const setRepeat = (value: string) => {
    const repeat = (value.replace('2', '') || null) as Repeat | null
    set({ repeat, repeat_every: value === 'week2' ? 2 : 1, repeat_days: repeat === 'week' ? v.repeat_days ?? [weekday(v.start_date)] : null, repeat_until: repeat ? v.repeat_until : null })
  }
  const toggleDay = (n: number) => {
    const days = v.repeat_days!.includes(n) ? v.repeat_days!.filter((x) => x !== n) : [...v.repeat_days!, n].sort()
    if (days.length) set({ repeat_days: days })
  }

  async function run(job: () => Promise<unknown>, done: Saved) {
    setBusy(true)
    try {
      await job()
      await onSaved(done)
      onClose()
    } catch (e) {
      setError(explain(e))
      setBusy(false)
      setAsk(null)
    }
  }
  function save(how?: 'once' | 'all') {
    const event = { ...v, title: v.title.trim() }
    const stop = (text: string) => { setError(text); setAsk(null) }
    if (!event.title) return stop('請輸入行程名稱。')
    if (event.end_date < event.start_date || (event.end_time && event.start_date === event.end_date && event.end_time < event.start_time!)) return stop('結束要在開始之後。')
    if (event.repeat_until && event.repeat_until < event.start_date) return stop('「重複到」的日期要在開始之後。')
    const done = (e: Draft) => ({ text: `已儲存：${sayDay(e.start_date)}${e.start_time ? ` ${e.start_time}` : ''}`, day: e.start_date })
    if (!occ) {
      const start_date = event.repeat === 'week' ? firstOn(event.start_date, event.repeat_days) : event.start_date
      const ready = { ...event, start_date, end_date: addDays(start_date, diffDays(event.start_date, event.end_date)) }
      return run(() => api.save(ready), done(ready))
    }
    if (occ.event.repeat && !how) return setAsk('save')
    if (how === 'once') return run(() => api.replaceOnce(event, occ.event.id, occ.start), done(event))
    return run(() => api.save(occ.event.repeat ? moveSeries(occ.event, occ.start, event) : { ...event, skips: [] }, occ.event.id), done(event))
  }
  function remove(how?: 'once' | 'all') {
    if (!how) return setAsk('delete')
    return run(() => api.remove(occ!.event.id, how === 'once' ? occ!.start : undefined), { text: `已刪除：${occ!.event.title}` })
  }
  // 不小心碰到外面時先問，免得打好的字不見。按「取消」就是真的不要了
  const leave = () => (JSON.stringify(d) === JSON.stringify(first) ? onClose() : setAsk('leave'))

  const reminders = REMINDERS[v.start_time ? 'timed' : 'allDay']
  const firstDay = v.repeat === 'week' ? firstOn(v.start_date, v.repeat_days) : v.start_date
  return (
    <Sheet label={occ ? '修改行程' : '新增行程'} tall onClose={leave}>
      <form onSubmit={(e) => e.preventDefault()}>
        <header className="bar-top">
          <button type="button" onClick={onClose}>取消</button>
          <h2>{occ ? '修改行程' : '新增行程'}</h2>
          <button type="button" className="strong" disabled={busy} onClick={() => save()}>{busy ? '儲存中' : '儲存'}</button>
        </header>
        {error && <p className="error" role="alert" ref={problem}>{error}</p>}
        {ask === 'leave' && (
          <Ask text="還沒儲存，要放棄嗎？">
            <button type="button" className="danger" onClick={onClose}>放棄</button>
            <button type="button" className="strong" disabled={busy} onClick={() => save()}>儲存</button>
            <button type="button" onClick={() => setAsk(null)}>繼續編輯</button>
          </Ask>
        )}
        {(ask === 'save' || ask === 'delete') && (
          <Ask text={!occ?.event.repeat ? '確定要刪除這個行程嗎？' : ask === 'save' ? '這是重複的行程，要改哪些？' : '這是重複的行程，要刪哪些？'}>
            {occ?.event.repeat && <button type="button" disabled={busy} onClick={() => (ask === 'save' ? save : remove)('once')}>只有這一次</button>}
            <button type="button" disabled={busy} className={ask === 'delete' ? 'danger' : ''} onClick={() => (ask === 'save' ? save : remove)('all')}>{occ?.event.repeat ? '全部' : '刪除'}</button>
            <button type="button" onClick={() => setAsk(null)}>先不要</button>
          </Ask>
        )}
        <label className="field"><span className="hide">名稱</span>
          <input className="title" value={d.title} maxLength={100} autoFocus={!occ} placeholder="名稱，或「下週一下午三點看牙醫」" enterKeyHint="done" onChange={(e) => { setD({ ...d, title: e.target.value }); setError('') }}
            onKeyDown={(e) => { // 鍵盤的「完成」只是打完字，要按上面的「儲存」才會存。選字時的 Enter 不算
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              apply(v)
              e.currentTarget.blur()
            }} />
        </label>
        {hint && (timed
          ? <button type="button" className="hint" onClick={() => apply(filled(hint))}>套用：{describeEvent(filled(hint), now.date)}</button>
          : <div className="hint"><span>會存成：{describeEvent(filled(hint), now.date)}</span><button type="button" onClick={() => setLiteral(true)}>照原文</button></div>)}
        <div className="chips" role="radiogroup" aria-label="分類">
          {(Object.keys(CATEGORIES) as Category[]).map((c) => (
            <button type="button" key={c} role="radio" aria-checked={v.category === c} className={`chip ${c}`} onClick={() => { setPicked(true); set({ category: c }) }}>{CATEGORIES[c]}</button>
          ))}
        </div>
        <div className="group">
          <label className="line">全天<input type="checkbox" className="switch" role="switch" checked={!v.start_time} onChange={(e) => setAllDay(e.target.checked)} /></label>
          <div className="line"><span>開始</span><span className="when">
            <input type="date" aria-label="開始日期" value={v.start_date} onChange={(e) => moveStart(e.target.value)} />
            {v.start_time && <input type="time" aria-label="開始時間" value={v.start_time} onChange={(e) => moveTime(e.target.value)} />}
          </span></div>
          <div className="line"><span>結束</span><span className="when">
            <input type="date" aria-label="結束日期" min={v.start_date} value={v.end_date} onChange={(e) => { if (e.target.value) { rolled.current = false; setWhen({ end_date: e.target.value }) } }} />
            {v.start_time && <input type="time" aria-label="結束時間" value={v.end_time ?? ''} onChange={(e) => moveEnd(e.target.value)} />}
          </span></div>
          {v.start_time && v.start_date !== v.end_date && timeRange(v)[1] && <p className="note in">結束在隔天</p>}
        </div>
        <div className="group">
          <label className="line">重複
            <select aria-label="重複" value={v.repeat === 'week' && v.repeat_every === 2 ? 'week2' : v.repeat ?? ''} onChange={(e) => setRepeat(e.target.value)}>
              <option value="">不重複</option>
              {Object.entries(REPEATS).map(([r, name]) => <option key={r} value={r}>{name}</option>)}
            </select>
          </label>
          {v.repeat === 'week' && (
            <div className="line days" role="group" aria-label="星期幾">
              {[...WEEKDAYS].map((name, n) => <button type="button" key={n} aria-label={`週${name}`} aria-pressed={v.repeat_days!.includes(n)} onClick={() => toggleDay(n)}>{name}</button>)}
            </div>
          )}
          {firstDay !== v.start_date && !occ && <p className="note in">第一次是 {sayDay(firstDay)}</p>}
          {v.repeat && <label className="line">重複到（可不填）<input type="date" min={v.start_date} value={v.repeat_until ?? ''} onChange={(e) => set({ repeat_until: e.target.value || null })} /></label>}
        </div>
        <div className="group">
          <label className="line">提醒
            <select aria-label="提醒" value={v.remind ?? ''} onChange={(e) => set({ remind: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">不提醒</option>
              {reminders.map(([m, name]) => <option key={m} value={m}>{name}</option>)}
            </select>
          </label>
          {v.remind !== null && <PushSwitch quiet />}
        </div>
        <label className="field"><span className="hide">備註</span><textarea rows={3} maxLength={2000} placeholder="備註" value={v.note} onChange={(e) => set({ note: e.target.value })} /></label>
        {occ && ask !== 'delete' && <button type="button" className="delete" disabled={busy} onClick={() => remove()}>刪除行程</button>}
      </form>
    </Sheet>
  )
}
