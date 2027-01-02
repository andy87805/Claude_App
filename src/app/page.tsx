'use client'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { DayEvents, timeLabel, WeekView } from '@/components/DayList'
import { EventForm, type Saved } from '@/components/EventForm'
import { Ask } from '@/components/Ask'
import { Seg } from '@/components/kit'
import { MonthView } from '@/components/MonthView'
import { Search } from '@/components/Search'
import { Settings } from '@/components/Settings'
import { Sheet } from '@/components/Sheet'
import { SignIn } from '@/components/SignIn'
import { paint, PrefsContext } from '@/components/prefs'
import { Arrow, Calendar } from '@/components/When'
import { Toast } from '@/components/Toast'
import { TodoForm, TodoList } from '@/components/Todos'
import { useDrag } from '@/components/useDrag'
import { added, applyChange, applyTodo, single, undo, undoTodo, type Change, type TodoChange } from '@/lib/changes'
import { api, ApiError, explain, holidays as latestHolidays, push, savedEvents, savedNames, savedPhoto, savedPrefs, savedTodos, waiting } from '@/lib/client'
import { addDays, addMonths, dayOfMonth, diffDays, gridWeeks, nowInTaipei, WEEKDAYS, weekday, weekStart, type Moment } from '@/lib/dates'
import { clashes, ems, expand, linesNeeded, moveSeries, moveTo, nextUp, occurrenceOn, type CalEvent, type Occurrence } from '@/lib/events'
import { HOLIDAYS } from '@/lib/holidays'
import type { Names } from '@/lib/naming'
import { DEFAULT, type Prefs } from '@/lib/prefs'
import { sortTodos, type Todo } from '@/lib/todos'

const GEAR = 'M10.1 5.2L10.4 2.7L13.6 2.7L13.9 5.2L15.5 5.8L17.4 4.3L19.7 6.6L18.2 8.5L18.8 10.1L21.3 10.4L21.3 13.6L18.8 13.9L18.2 15.5L19.7 17.4L17.4 19.7L15.5 18.2L13.9 18.8L13.6 21.3L10.4 21.3L10.1 18.8L8.5 18.2L6.6 19.7L4.3 17.4L5.8 15.5L5.2 13.9L2.7 13.6L2.7 10.4L5.2 10.1L5.8 8.5L4.3 6.6L6.6 4.3L8.5 5.8Z'

type View = 'month' | 'week'
/** back 是從哪個面板打開的，關掉後回到那裡 */
type Panel = { kind: 'day'; day: string; back?: Panel } | { kind: 'form'; occ: Occurrence | null; day: string; back?: Panel } | { kind: 'settings' } | { kind: 'search' } | { kind: 'jump' } | { kind: 'move'; occ: Occurrence; to: string } | { kind: 'todos' } | { kind: 'todo'; todo: Todo; back: Panel } | null

const monthDay = (d: string) => `${Number(d.slice(5, 7))}月${dayOfMonth(d)}日`
function weekTitle(cursor: string, from: number): string {
  const first = weekStart(cursor, from)
  const last = addDays(first, 6)
  return `${monthDay(first)}–${first.slice(0, 7) === last.slice(0, 7) ? `${dayOfMonth(last)}日` : monthDay(last)}`
}

export default function Page() {
  const [gate, setGate] = useState<'loading' | 'in' | 'out' | 'setup'>('loading')
  const [events, setEvents] = useState<CalEvent[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [offline, setOffline] = useState(false)
  const [now, setNow] = useState<Moment>({ date: '2027-01-01', time: '00:00' })
  const [cursor, setCursor] = useState('2027-01-01')
  const [view, setView] = useState<View>('month')
  const [panel, setPanel] = useState<Panel>(null)
  const [slide, setSlide] = useState('')
  const [holidays, setHolidays] = useState(HOLIDAYS)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<(Saved & { back?: () => Promise<void> }) | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT)
  const [names, setNames] = useState<Names>({}) // AI 取的短名稱
  const again = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [photo, setPhoto] = useState<string | null>(null)
  const [only, setOnly] = useState<string | null>(null) // 只看哪一類
  const [pending, setPending] = useState(0) // 還沒上傳的變更
  const [visit, setVisit] = useState(0) // 每次回到今天就加一，讓畫面重新捲到今天

  const refresh = useCallback(async function read(_?: unknown, left = 3) {
    try {
      const got = await api.events()
      if (got.events) setEvents(got.events)
      if (got.prefs) setPrefs(got.prefs)
      if (got.names) setNames(got.names)
      if (got.todos) setTodos(got.todos)
      // 有名稱正在縮短，過幾秒再拿一次；連續三次還沒好就等下次打開
      clearTimeout(again.current)
      if (got.naming && left > 0) again.current = setTimeout(read, 5000, undefined, left - 1)
      if (got.lost.length) setToast({ text: `有 ${got.lost.length} 個離線時的變更沒有成功，可能已經刪掉了。` })
      setOffline(false)
      setGate('in')
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setGate(e.setup ? 'setup' : 'out')
      else {
        setOffline(true)
        // 連不上時，只要以前登入過就先看存在手機裡的
        setGate((g) => (g === 'loading' ? (localStorage.getItem('events') ? 'in' : 'out') : g))
      }
    }
    setPending(waiting().length)
  }, [])

  const today = useRef('')
  useEffect(() => {
    const tick = () => {
      const at = nowInTaipei()
      // 放過半夜再打開時，跟著跳到今天
      if (today.current !== at.date) { today.current = at.date; setCursor(at.date) }
      setNow(at)
    }
    const wake = () => { if (document.visibilityState === 'visible') { tick(); refresh() } }
    tick()
    setPrefs(savedPrefs())
    setNames(savedNames())
    setTodos(savedTodos())
    savedPhoto().then(setPhoto).catch(() => {})
    const saved = savedEvents()
    if (saved.length) { setEvents(saved); setGate('in') }
    if (localStorage.getItem('view') === 'week') setView('week')
    // 點通知打開時，直接看那一天
    const openDay = (day: unknown) => { if (typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day)) { setCursor(day); setPanel({ kind: 'day', day }) } }
    const asked = new URLSearchParams(location.search)
    const day = asked.get('day')
    if (asked.has('todos')) { history.replaceState(null, '', `/${location.hash}`); setPanel({ kind: 'todos' }) }
    if (day) { history.replaceState(null, '', `/${location.hash}`); openDay(day) }
    const fromPush = (e: MessageEvent) => (e.data?.todo ? setPanel({ kind: 'todos' }) : openDay(e.data?.day))
    navigator.serviceWorker?.addEventListener('message', fromPush)
    refresh()
    latestHolidays().then(setHolidays).catch(() => {})
    // 還有沒上傳的，就過一下再試一次；訊號剛恢復時第一次常常會失敗
    const timer = setInterval(() => { tick(); if (waiting().length) refresh() }, 20_000)
    document.addEventListener('visibilitychange', wake)
    addEventListener('online', refresh)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((r) => r.active?.postMessage('save')).catch(() => {})
    }
    return () => { clearInterval(timer); clearTimeout(again.current); navigator.serviceWorker?.removeEventListener('message', fromPush); document.removeEventListener('visibilitychange', wake); removeEventListener('online', refresh) }
  }, [refresh])

  useEffect(() => { if (gate === 'in') push.renew().catch(() => {}) }, [gate])

  // 主題和背景照片。狀態列的顏色也跟著換
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = prefs.theme
    root.toggleAttribute('data-photo', !!photo)
    if (photo) root.style.setProperty('--photo', `url(${photo})`)
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const tint = () => document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim()))
    tint()
    dark.addEventListener('change', tint)
    return () => dark.removeEventListener('change', tint)
  }, [prefs.theme, photo])

  /** 變更送出或先存著之後：說一聲，再跟伺服器對一次 */
  const settle = useCallback(async (sent: boolean, done?: Saved, back?: () => Promise<void>) => {
    if (done) setToast({ ...done, text: sent ? done.text : `${done.text}（先存在手機，有網路時自動上傳）`, back })
    setPending(waiting().length)
    setOffline(!sent)
    if (sent) await refresh()
  }, [refresh])
  /** 送出變更，畫面先跟著變。沒有網路就先存著 */
  const commit = useCallback(async (changes: Change[], done?: Saved) => {
    let sent = true
    for (const c of changes) {
      sent = await api.change(c)
      setEvents((l) => applyChange(l, c))
    }
    const back = done?.undo ? undo(events, changes[0]) : []
    await settle(sent, done, back.length ? () => commit(back, { text: '已復原' }) : undefined)
  }, [events, settle])
  const commitTodo = useCallback(async (c: TodoChange, done?: Saved) => {
    const sent = await api.change(c)
    setTodos((l) => applyTodo(l, c))
    await settle(sent, done, done?.undo ? () => commitTodo(undoTodo(todos, c), { text: '已復原' }) : undefined)
  }, [todos, settle])
  const savePrefs = useCallback(async (p: Prefs) => {
    const was = prefs
    setPrefs(p)
    try { await api.savePrefs(p) } catch (e) { setPrefs(was); throw e }
    await refresh() // 刪掉分類時，行程的分類也會變
  }, [prefs, refresh])

  /** 把這一次搬到別天。重複的行程先問要改哪些 */
  const shift = (occ: Occurrence, to: string, how?: 'once' | 'all') => {
    if (occ.event.repeat && !how) return setPanel({ kind: 'move', occ, to })
    setPanel(null)
    const moved = moveTo(occ, to)
    const change: Change = how === 'once'
      ? { kind: 'once', id: occ.event.id, date: occ.start, event: added(single(moved)) }
      : { kind: 'edit', event: { ...(occ.event.repeat ? moveSeries(occ.event, occ.start, moved) : { ...moved, skips: [] }), id: occ.event.id } }
    const hit = clashes(events, how === 'once' ? single(moved) : moved, occ.event.id)[0]
    commit([change], { text: `已移到 ${monthDay(to)} 週${WEEKDAYS[weekday(to)]}${hit ? `，跟「${hit.title}」時間重疊` : ''}`, undo: true }).catch((e) => setToast({ text: explain(e) }))
  }
  const dragged = useDrag(gate === 'in' && !panel, (id, start, from, to) => {
    const occ = occurrenceOn(events, id, start)
    if (occ) shift(occ, addDays(start, diffDays(from, to)))
  })

  const move = useCallback((n: number) => {
    setSlide(n > 0 ? 'from-right' : 'from-left')
    setCursor((c) => (view === 'month' ? addMonths(c, n) : addDays(c, n * 7)))
  }, [view])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (panel || gate !== 'in' || (e.target as HTMLElement).closest('input,select,textarea')) return
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [move, panel, gate])

  const clearToast = useCallback(() => setToast(null), [])
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swipe = (x: number, y: number) => {
    const from = touch.current
    touch.current = null
    if (!dragged.current && from && Math.abs(x - from.x) > 50 && Math.abs(x - from.x) > 1.5 * Math.abs(y - from.y)) move(x < from.x ? 1 : -1)
  }

  if (gate === 'loading') return null
  if (gate !== 'in') return <SignIn setup={gate === 'setup'} onDone={refresh} />

  const first = prefs.monday ? 1 : 0
  const filter = prefs.categories.find((c) => c.id === only)
  const shown = filter ? events.filter((e) => e.category === filter.id) : events
  const switchTo = (v: View) => {
    // 從月換到週時，看的是這個月就到本週，否則到該月第一週
    if (v === 'week' && view === 'month') setCursor((c) => (c.slice(0, 7) === now.date.slice(0, 7) ? now.date : addMonths(c, 0)))
    setSlide('')
    setView(v)
    localStorage.setItem('view', v)
  }
  const inView = view === 'month' ? cursor.slice(0, 7) === now.date.slice(0, 7) : weekStart(cursor, first) === weekStart(now.date, first)
  const up = nextUp(shown, now)
  // 打開別的畫面時，上一件事的訊息就收掉，不會蓋住按鈕
  const open = (next: Panel) => { setToast(null); setPanel(next) }
  const edit = (occ: Occurrence, back?: Panel) => open({ kind: 'form', occ, day: occ.start, back })
  const add = (day: string, back?: Panel) => open({ kind: 'form', occ: null, day, back })
  const back = () => setPanel(panel && 'back' in panel && panel.back ? panel.back : null)
  const visible = (day: string) => (view === 'month' ? gridWeeks(cursor, first).includes(weekStart(day, first)) : weekStart(cursor, first) === weekStart(day, first))
  const left = sortTodos(todos, now.date).open.length
  const unit = view === 'month' ? '個月' : '週'

  const goTo = (day: string) => { setSlide(''); setCursor(day); back() }
  const title = view === 'month' ? `${cursor.slice(0, 4)}年${Number(cursor.slice(5, 7))}月` : weekTitle(cursor, first)
  const far = toast?.day && !panel && !visible(toast.day) ? toast.day : null
  return (
    <PrefsContext value={prefs}>
    <div className="app">
      <header className="top">
        <button className="pill icon" aria-label="回到今天" disabled={view === 'month' && inView} onClick={() => { setSlide(''); setCursor(now.date); setVisit(visit + 1) }}>
          <svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d="M3.5 6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v12.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /><path fill="currentColor" d="M3.5 4.5h17V8h-17z" /><text x="12" y="17.4" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor">{dayOfMonth(now.date)}</text></svg>
        </button>
        <div className="middle">
          <div className="pill title">
            <button className="turn" aria-label={`上一${unit}`} onClick={() => move(-1)}><Arrow back /></button>
            <div className="jump">
              <h1 style={{ '--em': ems(title) } as CSSProperties}>{title}</h1>
              <button aria-label={view === 'month' ? '換月份' : '跳到日期'} onClick={() => open({ kind: 'jump' })} />
            </div>
            <button className="turn" aria-label={`下一${unit}`} onClick={() => move(1)}><Arrow /></button>
          </div>
        </div>
        <Seg label="顯示方式" items={[['month', '月'], ['week', '週']]} value={view} onPick={switchTo}>
          <button className="gear" aria-label="設定" onClick={() => open({ kind: 'settings' })}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" d={GEAR} /><circle cx="12" cy="12" r="3.1" fill="none" stroke="currentColor" strokeWidth="1.9" /></svg></button>
        </Seg>
      </header>

      <main key={`${view}${view === 'month' ? cursor.slice(0, 7) : weekStart(cursor, first)}${visit}`} className={slide}
        onTouchStart={(e) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }}
        onTouchEnd={(e) => swipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}>
        {view === 'month'
          ? <MonthView events={shown} names={names} holidays={holidays} cursor={cursor} now={now} onDay={(day) => open({ kind: 'day', day })} />
          : <WeekView events={shown} holidays={holidays} cursor={cursor} now={now} onPick={(o) => edit(o)} onAdd={(d) => add(d)} />}
      </main>

      <footer className="bottom">
        {filter && <button className="only tone" style={paint(filter.color)} onClick={() => setOnly(null)}>只看「{filter.name}」<span>顯示全部</span></button>}
        <button className="pill next" onClick={() => up && edit(up.occ)} disabled={!up}>
          <small>{pending ? `離線，${pending} 個變更等著上傳` : offline ? '離線，顯示上次的資料' : !up ? '接下來兩個月' : up.state === 'now' ? '進行中' : <><i>下一個・</i>{`${up.occ.start === now.date ? '' : `${monthDay(up.occ.start)} 週${WEEKDAYS[weekday(up.occ.start)]} `}${timeLabel(up.occ, up.occ.start)[0]}`}</>}</small>
          <span className={up && linesNeeded(up.occ.title, 136, 16) > 1 ? 'long' : undefined}>{up ? up.occ.title : '沒有行程'}</span>
        </button>
        <button className="pill plus" aria-label={`提醒事項${left ? `，${left} 個` : ''}`} onClick={() => open({ kind: 'todos' })}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M10 6h10M10 12h10M10 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></svg>
          {left > 0 && <b>{left > 99 ? '99+' : left}</b>}
        </button>
        <button className="pill plus" aria-label="搜尋和篩選" onClick={() => { setQuery(''); open({ kind: 'search' }) }}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20" /></svg>
        </button>
        <button className="pill plus" aria-label="新增行程" onClick={() => add(inView ? now.date : view === 'month' ? addMonths(cursor, 0) : weekStart(cursor, first))}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M12 4v16M4 12h16" /></svg>
        </button>
      </footer>

      {panel?.kind === 'day' && (
        <Sheet key={panel.day} label={`${monthDay(panel.day)}的行程`} onClose={back}>
          <header className="bar-top"><button onClick={back}>{panel.back ? '返回' : '關閉'}</button><h2>{monthDay(panel.day)} 週{WEEKDAYS[weekday(panel.day)]}{holidays[panel.day] && <small>{holidays[panel.day]}</small>}</h2><button className="strong" onClick={() => add(panel.day, panel)}>新增</button></header>
          <div className="items day"><DayEvents links occs={expand(shown, panel.day, panel.day)} day={panel.day} now={now} onPick={(o) => edit(o, panel)} /></div>
          {!expand(shown, panel.day, panel.day).length && <p className="empty">{filter ? `這天沒有「${filter.name}」的行程` : '這天沒有行程'}</p>}
        </Sheet>
      )}
      {panel?.kind === 'jump' && (
        <Sheet label={view === 'month' ? '換月份' : '跳到日期'} onClose={back}>
          <header className="bar-top"><button onClick={back}>關閉</button><h2>{view === 'month' ? '換月份' : '跳到日期'}</h2><span /></header>
          <Calendar events={shown} holidays={holidays} today={now.date} value={cursor} onPick={goTo} onMonth={view === 'month' ? goTo : undefined} />
        </Sheet>
      )}
      {panel?.kind === 'form' && <EventForm key={panel.occ?.event.id ?? 'new'} occ={panel.occ} events={events} holidays={holidays} day={panel.day} now={now} onClose={back} onChange={(c, done) => commit([c], done)} />}
      {panel?.kind === 'todos' && <TodoList todos={todos} now={now} onPick={(todo) => open({ kind: 'todo', todo, back: panel })} onChange={commitTodo} onClose={() => setPanel(null)} />}
      {panel?.kind === 'todo' && <TodoForm key={panel.todo.id} todo={panel.todo} events={events} holidays={holidays} now={now} onClose={back} onChange={commitTodo} />}
      {panel?.kind === 'search' && <Search events={events} query={query} now={now} only={filter?.id ?? null} onOnly={(id) => { setOnly(id); setPanel(null) }} onQuery={setQuery} onPick={(day) => { setSlide(''); setCursor(day); setPanel({ kind: 'day', day, back: panel }) }} onClose={() => setPanel(null)} />}
      {panel?.kind === 'settings' && <Settings events={events} prefs={prefs} photo={photo} onPrefs={savePrefs} onPhoto={setPhoto} onRestore={(event) => commit([{ kind: 'restore', event }], { text: `已救回：${event.title}` })} onClose={() => setPanel(null)} onSignedOut={() => { setPanel(null); setEvents([]); setTodos([]); setGate('out') }} />}
      {panel?.kind === 'move' && (
        <Sheet label="移動重複的行程" onClose={() => setPanel(null)}>
          <div className="moving"><Ask text={`「${panel.occ.event.title}」會移到 ${monthDay(panel.to)} 週${WEEKDAYS[weekday(panel.to)]}。這是重複的行程，要改哪些？`}>
            <button type="button" onClick={() => shift(panel.occ, panel.to, 'once')}>只有這一次</button>
            <button type="button" onClick={() => shift(panel.occ, panel.to, 'all')}>全部</button>
            <button type="button" onClick={() => setPanel(null)}>先不要</button>
          </Ask></div>
        </Sheet>
      )}
      {toast && <Toast key={toast.text} under={panel} text={toast.text} onDone={clearToast}
        {...(toast.back ? { action: '復原', onAction: () => { setToast(null); toast.back!().catch((e) => setToast({ text: explain(e) })) } }
          : far && { action: '查看', onAction: () => { setSlide(''); setCursor(far); setToast(null) } })} />}
    </div>
    </PrefsContext>
  )
}
