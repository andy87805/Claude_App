'use client'
import { useEffect, useRef, useState } from 'react'
import { added, single, type Change } from '@/lib/changes'
import { api, explain } from '@/lib/client'
import { addDays, dayOfMonth, diffDays, firstOn, WEEKDAYS, weekday, weekOrder, type Moment } from '@/lib/dates'
import { clashes, moveDays, moveSeries, moveTo, REMINDERS, suggest, timeRange, titleOn, type CalEvent, type Draft, type Occurrence, type Repeat } from '@/lib/events'
import { categoryOf } from '@/lib/prefs'
import { describeEvent, hear } from '@/lib/speech'
import { sort } from '@/lib/topics'
import { Ask } from './Ask'
import { NoteLinks } from './NoteLinks'
import { paint, usePrefs } from './prefs'
import { PushSwitch } from './PushSwitch'
import { Sheet } from './Sheet'
import { Check, Face, Icon, ICONS, Options, Tags } from './kit'
import { Unfold } from './Unfold'
import { Calendar, hhmm as clock, mins, shortDay, When, type Field } from './When'

const sayDay = (d: string) => `${Number(d.slice(5, 7))}月${dayOfMonth(d)}日 週${WEEKDAYS[weekday(d)]}`
const REPEATS = { day: '每天', week: '每週', week2: '每兩週', month: '每月', year: '每年', age: '每年・生日', years: '每年・紀念日' }

const WHEN = ['start_date', 'end_date', 'start_time', 'end_time', 'repeat', 'repeat_every', 'repeat_days'] as const

/** 結束在隔天，而且時間比開始早，例如 23:00 到 01:00 */
const overnight = (e: Draft) => !!e.end_time && diffDays(e.start_date, e.end_date) === 1 && e.end_time < e.start_time!

export type Saved = { text: string; day?: string; undo?: boolean }
type Props = { occ: Occurrence | null; events: CalEvent[]; holidays: Record<string, string>; day: string; now: Moment; onClose: () => void; onChange: (c: Change, done: Saved) => Promise<void> }
export function EventForm({ occ, events, holidays, day, now, onClose, onChange }: Props) {
  const prefs = usePrefs()
  const [first] = useState<Draft>(() => {
    if (!occ) return { title: '', start_date: day, end_date: day, start_time: null, end_time: null, category: prefs.categories[0].id, note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: prefs.remind_all_day, mark: null, since: null }
    const { id: _id, skips: _skips, ...e } = occ.event
    return { ...e, start_date: occ.start, end_date: occ.end, repeat_every: e.repeat_every ?? 1, repeat_days: e.repeat === 'week' ? e.repeat_days ?? [weekday(occ.start)] : null, remind: e.remind ?? null, mark: e.mark ?? null, since: e.since ?? null }
  })
  const [d, setD] = useState(first)
  const [ask, setAsk] = useState<'save' | 'delete' | 'leave' | 'copy' | Occurrence[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [timed, setTimed] = useState(false) // 自己改過日期或時間，就不再用句子裡的蓋掉
  const [picked, setPicked] = useState(false) // 自己選過分類
  const [used, setUsed] = useState('') // 點過的舊行程名稱
  const [copyTo, setCopyTo] = useState(() => addDays(first.start_date, 1))
  const [open, setOpen] = useState<Field | 'repeat' | 'until' | 'remind' | null>(null) // 展開了哪一個
  const [literal, setLiteral] = useState(false) // 名稱就照打的字，不要解讀
  // 結束時間比開始早，自動算成隔天的
  const rolled = useRef(overnight(first))
  const problem = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (error) problem.current?.scrollIntoView({ block: 'center' }) }, [error])
  // 直接打「下週一下午三點看牙醫」也可以，跟 Siri 用同一套規則
  const spoken = occ || literal ? null : hear(d.title, now, d.start_date, prefs)
  const heard = spoken?.event
  const hint = heard && heard.title !== d.title.trim() ? heard : null
  const filled = (h: Draft): Draft => ({
    ...d, title: h.title, start_date: h.start_date, end_date: h.end_date,
    ...((h.start_time || !timed) && { start_time: h.start_time, end_time: h.end_time, remind: h.remind }),
    ...(h.repeat && { repeat: h.repeat, repeat_every: h.repeat_every, repeat_days: h.repeat_days }),
  })
  // 畫面上的欄位直接顯示聽懂的結果；動了其他欄位或按「完成」，就以這個結果為準
  const named = hint && !timed ? filled(hint) : d
  // 沒有自己選過，分類就跟著名稱走。規則不確定時停下來再問 AI
  const name = occ || picked ? '' : heard?.title ?? d.title.trim()
  const guess = !name ? null : spoken ? { category: spoken.event.category, unsure: spoken.unsure } : sort(name, prefs.categories, false)
  const unsure = guess?.unsure ? name : ''
  const [smart, setSmart] = useState<{ name: string; category: string } | null>(null)
  useEffect(() => {
    if (!unsure) return
    const wait = setTimeout(() => api.sort(unsure).then((category) => category && setSmart({ name: unsure, category })).catch(() => {}), 500)
    return () => clearTimeout(wait)
  }, [unsure])
  const v = guess ? { ...named, category: unsure && smart?.name === unsure ? smart.category : guess.category } : named
  const set = (o: Partial<Draft>) => { setD({ ...v, ...o }); setError('') }
  const setWhen = (o: Partial<Draft>) => { setTimed(true); set(o) }
  const apply = (e: Draft) => { rolled.current = overnight(e); setD(e); setError('') }

  const moveStart = (start_date: string) => {
    setWhen({ start_date, end_date: addDays(start_date, diffDays(v.start_date, v.end_date)), repeat_days: moveDays(v.repeat_days, v.start_date, start_date) })
  }
  const moveTime = (start_time: string) => {
    if (v !== d) rolled.current = overnight(v)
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
  const setLength = (m: number) => {
    const end = mins(v.start_time!) + m
    rolled.current = end >= 1440
    setWhen({ end_time: clock(end), end_date: addDays(v.start_date, Math.floor(end / 1440)) })
  }
  const setAllDay = (on: boolean) => {
    const from = Math.min((Math.floor(mins(now.time) / 60) + 1) * 60, 22 * 60)
    if (v !== d) rolled.current = overnight(v)
    if (on && open?.endsWith('time')) setOpen(null)
    const end_date = rolled.current ? v.start_date : v.end_date
    rolled.current = false
    setWhen(on ? { start_time: null, end_time: null, end_date, remind: prefs.remind_all_day } : { start_time: clock(from), end_time: clock(from + 60), remind: prefs.remind })
  }
  const setRepeat = (value: string) => {
    const mark = value === 'age' || value === 'years' ? value : null
    const repeat = (mark ? 'year' : value.replace('2', '') || null) as Repeat | null
    set({ repeat, mark, since: mark ? v.since : null, repeat_every: value === 'week2' ? 2 : 1, repeat_days: repeat === 'week' ? v.repeat_days ?? [weekday(v.start_date)] : null, repeat_until: repeat ? v.repeat_until : null })
  }
  const toggleDay = (n: number) => {
    const days = v.repeat_days!.includes(n) ? v.repeat_days!.filter((x) => x !== n) : [...v.repeat_days!, n].sort()
    if (days.length) set({ repeat_days: days })
  }

  /** 點以前打過的行程：時間和分類一起填好，日期不變。已經有時間的就不改 */
  const reuse = (e: CalEvent) => {
    const length = diffDays(e.start_date, e.end_date)
    setUsed(e.title)
    setPicked(true)
    setLiteral(true)
    apply({ ...v, title: e.title, category: e.category, ...(!v.start_time && { start_time: e.start_time, end_time: e.end_time, end_date: addDays(v.start_date, length), remind: e.remind }) })
  }

  async function run(change: Change, done: Saved) {
    setBusy(true)
    try {
      await onChange(change, done)
      onClose()
    } catch (e) {
      setError(explain(e))
      setBusy(false)
      setAsk(null)
    }
  }
  /** sure 是已經知道時間重疊，還是要存 */
  function save(how?: 'once' | 'all', sure = false) {
    const event = { ...v, title: v.title.trim() }
    const stop = (text: string) => { setError(text); setAsk(null) }
    if (!event.title) return stop('請輸入行程名稱。')
    if (event.end_date < event.start_date || (event.end_time && event.start_date === event.end_date && event.end_time < event.start_time!)) return stop('結束要在開始之後。')
    if (event.repeat_until && event.repeat_until < event.start_date) return stop('「重複到」的日期要在開始之後。')
    if (event.mark && !(event.since && event.since >= 1800 && event.since <= 2200)) return stop(event.mark === 'age' ? '請填出生的年份，例如 1990。' : '請填開始的年份，例如 2020。')
    const done = (e: Draft) => ({ text: `已儲存：${sayDay(e.start_date)}${e.start_time ? ` ${e.start_time}` : ''}`, day: e.start_date })
    if (!occ) {
      const start_date = event.repeat === 'week' ? firstOn(event.start_date, event.repeat_days) : event.start_date
      const ready = { ...event, start_date, end_date: addDays(start_date, diffDays(event.start_date, event.end_date)) }
      const hit = sure ? [] : clashes(events, ready)
      return hit.length ? setAsk(hit) : run({ kind: 'add', event: added(ready) }, done(ready))
    }
    // 只改名稱或備註時，不用再說一次時間重疊
    const moved = WHEN.some((k) => JSON.stringify(event[k]) !== JSON.stringify(first[k]))
    const hit = sure || how || !moved ? [] : clashes(events, event, occ.event.id)
    if (hit.length) return setAsk(hit)
    if (occ.event.repeat && !how) return setAsk('save')
    if (how === 'once') return run({ kind: 'once', id: occ.event.id, date: occ.start, event: added(single(event)) }, done(event))
    return run({ kind: 'edit', event: { skips: [], ...(occ.event.repeat ? moveSeries(occ.event, occ.start, event) : event), id: occ.event.id } }, done(event))
  }
  function remove(how?: 'once' | 'all') {
    if (!how) return setAsk('delete')
    return run({ kind: 'remove', id: occ!.event.id, ...(how === 'once' && { date: occ!.start }) }, { text: `已刪除：${occ!.event.title}`, undo: true })
  }
  const copy = () => run({ kind: 'add', event: added(single(moveTo(occ!, copyTo))) }, { text: `已複製到 ${sayDay(copyTo)}`, day: copyTo })
  // 不小心碰到外面時先問，免得打好的字不見。按「取消」就是真的不要了
  const leave = () => (JSON.stringify(d) === JSON.stringify(first) ? onClose() : setAsk('leave'))

  const old = occ || d.title.trim() === used || (hint && timed) ? [] : suggest(events, v.title).filter((e) => !hint || e.title !== v.title)
  const days = { events, holidays, today: now.date }
  const color = categoryOf(prefs.categories, v.category).color
  const repeats: [string, string][] = [['', '不重複'], ...Object.entries(REPEATS)]
  const repeat = v.repeat === 'week' && v.repeat_every === 2 ? 'week2' : v.mark ?? v.repeat ?? ''
  const reminders: [string, string][] = [['', '不提醒'], ...REMINDERS[v.start_time ? 'timed' : 'allDay'].map(([m, name]): [string, string] => [String(m), name])]
  const remind = String(v.remind ?? '')
  const firstDay = v.repeat === 'week' ? firstOn(v.start_date, v.repeat_days) : v.start_date
  return (
    <Sheet label={occ ? '修改行程' : '新增行程'} tall onClose={leave}>
      <form onSubmit={(e) => e.preventDefault()}>
        <header className="bar-top">
          <button type="button" className="round" aria-label="取消" onClick={onClose}><Icon d={ICONS.close} /></button>
          <h2>{occ ? '修改行程' : '新增行程'}</h2>
          <button type="button" className="strong" disabled={busy} aria-label={busy ? '儲存中' : '儲存'} onClick={() => save()}>{busy ? <i className="spin" /> : '儲存'}</button>
        </header>
        {error && <p className="error" role="alert" ref={problem}>{error}</p>}
        {ask === 'leave' && (
          <Ask text="還沒儲存，要放棄嗎？">
            <button type="button" className="danger" onClick={onClose}>放棄</button>
            <button type="button" className="strong" disabled={busy} onClick={() => save()}>儲存</button>
            <button type="button" onClick={() => setAsk(null)}>繼續編輯</button>
          </Ask>
        )}
        {Array.isArray(ask) && (
          <Ask text={`這個時間已經有${ask.slice(0, 2).map((o) => `「${o.title}」${sayDay(o.start)} ${timeRange(o.event).join('–')}`).join('、')}${ask.length > 2 ? `，還有 ${ask.length - 2} 個` : ''}。`}>
            <button type="button" className="strong" disabled={busy} onClick={() => save(undefined, true)}>還是儲存</button>
            <button type="button" onClick={() => setAsk(null)}>回去改</button>
          </Ask>
        )}
        {(ask === 'save' || ask === 'delete') && (
          <Ask text={!occ?.event.repeat ? '確定要刪除這個行程嗎？' : ask === 'save' ? '這是重複的行程，要改哪些？' : '這是重複的行程，要刪哪些？'}>
            {occ?.event.repeat && <button type="button" disabled={busy} onClick={() => (ask === 'save' ? save('once') : remove('once'))}>只有這一次</button>}
            <button type="button" disabled={busy} className={ask === 'delete' ? 'danger' : ''} onClick={() => (ask === 'save' ? save('all') : remove('all'))}>{occ?.event.repeat ? '全部' : '刪除'}</button>
            <button type="button" onClick={() => setAsk(null)}>先不要</button>
          </Ask>
        )}
        <div className="group name">
        <label className="title"><span className="hide">名稱</span>
          <input value={d.title} maxLength={100} data-first={occ ? undefined : ''} placeholder="名稱，或「下週一下午三點看牙醫」" enterKeyHint="done" onChange={(e) => { setD({ ...d, title: e.target.value }); setError('') }}
            onKeyDown={(e) => { // 鍵盤的「完成」只是打完字，要按上面的「儲存」才會存。選字時的 Enter 不算
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              apply(v)
              e.currentTarget.blur()
            }} />
          {hint && !timed && <i className="done" aria-hidden="true"><Check /></i>}
        </label>
        {hint && (timed
          ? <button type="button" className="hint" onClick={() => apply(filled(hint))}>套用：{describeEvent(filled(hint), now.date)}</button>
          : <div className="hint"><span>會存成：{describeEvent(filled(hint), now.date)}</span><button type="button" onClick={() => setLiteral(true)}>照原文</button></div>)}
        {old.length > 0 && (
          <div className="again" role="group" aria-label="以前打過的行程">
            {old.map((e) => <button type="button" key={e.id} onClick={() => reuse(e)}><i className="tone" style={paint(categoryOf(prefs.categories, e.category).color)} aria-hidden="true" /><span>{e.title}</span><small>{timeRange(e).join('–')}</small></button>)}
          </div>
        )}
        <Tags items={prefs.categories} on={[categoryOf(prefs.categories, v.category).id]} onPick={(category) => { setPicked(true); set({ category }) }} />
        </div>
        <div className="group">
          <label className="line"><span className={v.start_time ? 'disc' : 'disc lit'}><Icon d={ICONS.clock} /></span><b>全天</b><input type="checkbox" className="switch" role="switch" checked={!v.start_time} onChange={(e) => setAllDay(e.target.checked)} /></label>
          <When {...days} v={v} open={open} onOpen={setOpen} color={color} onStart={moveStart} onEnd={(end_date) => { rolled.current = false; setWhen({ end_date }) }}
            onFrom={moveTime} onTo={moveEnd} onTimed={() => setAllDay(false)} onLength={setLength} />
          {v.start_time && v.start_date !== v.end_date && timeRange(v)[1] && <p className="note in">結束在隔天</p>}
        </div>
        <div className="duo">
          <Face icon={ICONS.repeat} label="重複" name={repeats.find(([r]) => r === repeat)![1]} value={repeat} on={!!repeat} open={open === 'repeat'} onOpen={() => setOpen(open === 'repeat' ? null : 'repeat')} />
          <Face icon={ICONS.bell} label="提醒" name={reminders.find(([m]) => m === remind)?.[1] ?? '已設定'} value={remind} on={!!remind} open={open === 'remind'} onOpen={() => setOpen(open === 'remind' ? null : 'remind')} />
        </div>
        {open === 'repeat' && <Unfold><div className="group"><Options label="重複" items={repeats} value={repeat} onPick={(r) => { setRepeat(r); setOpen(null) }} /></div></Unfold>}
        {open === 'remind' && <Unfold><div className="group"><Options label="提醒" items={reminders} value={remind} onPick={(m) => { set({ remind: m === '' ? null : Number(m) }); setOpen(null) }} /></div></Unfold>}
        {v.repeat && <div className="group">
          {v.repeat === 'week' && (
            <div className="line days" role="group" aria-label="星期幾">
              {weekOrder(prefs.monday ? 1 : 0).map((n) => <button type="button" key={n} aria-label={`週${WEEKDAYS[n]}`} aria-pressed={v.repeat_days!.includes(n)} onClick={() => toggleDay(n)}>{WEEKDAYS[n]}</button>)}
            </div>
          )}
          {v.mark && <label className="line">{v.mark === 'age' ? '哪一年出生' : '從哪一年開始'}<input type="number" inputMode="numeric" min={1800} max={2200} placeholder="西元年" value={v.since ?? ''} onChange={(e) => set({ since: e.target.value ? Number(e.target.value) : null })} /></label>}
          {titleOn(v, v.start_date) !== v.title && v.title.trim() && v.since! >= 1800 && <p className="note in">{v.start_date.slice(0, 4)} 年會顯示「{titleOn({ ...v, title: v.title.trim() }, v.start_date)}」</p>}
          {firstDay !== v.start_date && !occ && <p className="note in">第一次是 {sayDay(firstDay)}</p>}
          <div className="line">重複到<button type="button" className="pick" aria-expanded={open === 'until'} aria-label={`重複到：${v.repeat_until ? shortDay(v.repeat_until, now.date) : '不限'}`} onClick={() => setOpen(open === 'until' ? null : 'until')}>{v.repeat_until ? shortDay(v.repeat_until, now.date) : '不限'}</button></div>
          {open === 'until' && (
            <Unfold>
              <div className="lengths"><button type="button" aria-pressed={!v.repeat_until} onClick={() => { set({ repeat_until: null }); setOpen(null) }}>不限，一直重複</button></div>
              <Calendar {...days} value={v.repeat_until ?? v.start_date} min={v.start_date} range={[v.start_date, v.repeat_until ?? v.start_date]} color={color} onPick={(repeat_until) => set({ repeat_until })} />
            </Unfold>
          )}
        </div>}
        {v.remind !== null && <PushSwitch quiet />}
        <label className="group memo"><span className="disc"><Icon d={ICONS.note} /></span><span className="hide">備註</span><textarea rows={2} maxLength={2000} placeholder="備註" value={v.note} onChange={(e) => set({ note: e.target.value })} /></label>
        <NoteLinks note={v.note} />
        {occ && <div className="acts">{JSON.stringify(d) === JSON.stringify(first) && (ask === 'copy'
          ? <Ask text="複製到哪一天？時間和備註會一起帶過去。">
              <Calendar {...days} value={copyTo} onPick={setCopyTo} />
              <button type="button" className="strong" disabled={busy} onClick={copy}>複製到 {shortDay(copyTo, now.date)}</button>
              <button type="button" onClick={() => setAsk(null)}>先不要</button>
            </Ask>
          : <button type="button" disabled={busy} onClick={() => setAsk('copy')}><Icon d={ICONS.copy} />複製到別天</button>)}
          {ask !== 'delete' && <button type="button" className="red" disabled={busy} onClick={() => remove()}><Icon d={ICONS.trash} />刪除行程</button>}
        </div>}
      </form>
    </Sheet>
  )
}
