'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DayEvents, timeLabel, WeekView } from '@/components/DayList'
import { EventForm, type Saved } from '@/components/EventForm'
import { MonthView } from '@/components/MonthView'
import { Search } from '@/components/Search'
import { Settings } from '@/components/Settings'
import { Sheet } from '@/components/Sheet'
import { SignIn } from '@/components/SignIn'
import { Toast } from '@/components/Toast'
import { api, ApiError, holidays as latestHolidays, push, savedEvents } from '@/lib/client'
import { addDays, addMonths, dayOfMonth, gridWeeks, nowInTaipei, WEEKDAYS, weekday, weekStart, type Moment } from '@/lib/dates'
import { expand, linesNeeded, nextUp, type CalEvent, type Occurrence } from '@/lib/events'
import { HOLIDAYS } from '@/lib/holidays'

type View = 'month' | 'week'
/** back 是從哪個面板打開的，關掉後回到那裡 */
type Panel = { kind: 'day'; day: string; back?: Panel } | { kind: 'form'; occ: Occurrence | null; day: string; back?: Panel } | { kind: 'settings' } | { kind: 'search' } | null

const monthDay = (d: string) => `${Number(d.slice(5, 7))}月${dayOfMonth(d)}日`
function weekTitle(cursor: string): string {
  const first = weekStart(cursor)
  const last = addDays(first, 6)
  return `${monthDay(first)}–${first.slice(0, 7) === last.slice(0, 7) ? `${dayOfMonth(last)}日` : monthDay(last)}`
}

export default function Page() {
  const [gate, setGate] = useState<'loading' | 'in' | 'out' | 'setup'>('loading')
  const [events, setEvents] = useState<CalEvent[]>([])
  const [offline, setOffline] = useState(false)
  const [now, setNow] = useState<Moment>({ date: '2027-01-01', time: '00:00' })
  const [cursor, setCursor] = useState('2027-01-01')
  const [view, setView] = useState<View>('month')
  const [panel, setPanel] = useState<Panel>(null)
  const [slide, setSlide] = useState('')
  const [holidays, setHolidays] = useState(HOLIDAYS)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<Saved | null>(null)
  const [visit, setVisit] = useState(0) // 每次回到今天就加一，讓畫面重新捲到今天

  const refresh = useCallback(async () => {
    try {
      setEvents(await api.events())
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
    const saved = savedEvents()
    if (saved.length) { setEvents(saved); setGate('in') }
    if (localStorage.getItem('view') === 'week') setView('week')
    // 點通知打開時，直接看那一天
    const openDay = (day: unknown) => { if (typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day)) { setCursor(day); setPanel({ kind: 'day', day }) } }
    const day = new URLSearchParams(location.search).get('day')
    if (day) { history.replaceState(null, '', `/${location.hash}`); openDay(day) }
    const fromPush = (e: MessageEvent) => openDay(e.data?.day)
    navigator.serviceWorker?.addEventListener('message', fromPush)
    refresh()
    latestHolidays().then(setHolidays).catch(() => {})
    const timer = setInterval(tick, 20_000)
    document.addEventListener('visibilitychange', wake)
    addEventListener('online', refresh)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((r) => r.active?.postMessage('save')).catch(() => {})
    }
    return () => { clearInterval(timer); navigator.serviceWorker?.removeEventListener('message', fromPush); document.removeEventListener('visibilitychange', wake); removeEventListener('online', refresh) }
  }, [refresh])

  useEffect(() => { if (gate === 'in') push.renew().catch(() => {}) }, [gate])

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
    if (from && Math.abs(x - from.x) > 50 && Math.abs(x - from.x) > 1.5 * Math.abs(y - from.y)) move(x < from.x ? 1 : -1)
  }

  if (gate === 'loading') return null
  if (gate !== 'in') return <SignIn setup={gate === 'setup'} onDone={refresh} />

  const switchTo = (v: View) => {
    // 從月換到週時，看的是這個月就到本週，否則到該月第一週
    if (v === 'week' && view === 'month') setCursor((c) => (c.slice(0, 7) === now.date.slice(0, 7) ? now.date : addMonths(c, 0)))
    setSlide('')
    setView(v)
    localStorage.setItem('view', v)
  }
  const inView = view === 'month' ? cursor.slice(0, 7) === now.date.slice(0, 7) : weekStart(cursor) === weekStart(now.date)
  const up = nextUp(events, now)
  const edit = (occ: Occurrence, back?: Panel) => setPanel({ kind: 'form', occ, day: occ.start, back })
  const add = (day: string, back?: Panel) => setPanel({ kind: 'form', occ: null, day, back })
  const back = () => setPanel(panel && 'back' in panel && panel.back ? panel.back : null)
  const visible = (day: string) => (view === 'month' ? gridWeeks(cursor).includes(weekStart(day)) : weekStart(cursor) === weekStart(day))
  const unit = view === 'month' ? '個月' : '週'

  return (
    <div className="app">
      <header className="top">
        <button className="pill icon" aria-label="回到今天" disabled={view === 'month' && inView} onClick={() => { setSlide(''); setCursor(now.date); setVisit(visit + 1) }}>
          <svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d="M3.5 6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v12.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /><path fill="currentColor" d="M3.5 4.5h17V8h-17z" /><text x="12" y="17.4" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor">{dayOfMonth(now.date)}</text></svg>
        </button>
        <div className="middle">
        <button className="pill icon nav" aria-label={`上一${unit}`} onClick={() => move(-1)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M15 5l-7 7 7 7" /></svg></button>
        <label className="pill title">
          <h1>{view === 'month' ? `${cursor.slice(0, 4)}年${Number(cursor.slice(5, 7))}月` : weekTitle(cursor)}</h1>
          <input type="date" aria-label="跳到日期" value={cursor} onChange={(e) => { if (e.target.value) { setSlide(''); setCursor(e.target.value) } }} onClick={(e) => e.currentTarget.showPicker?.()} />
        </label>
        <button className="pill icon nav" aria-label={`下一${unit}`} onClick={() => move(1)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg></button>
        </div>
        <div className="pill seg" role="group" aria-label="顯示方式">
          <button aria-pressed={view === 'month'} onClick={() => switchTo('month')}>月</button>
          <button aria-pressed={view === 'week'} onClick={() => switchTo('week')}>週</button>
          <button className="dots" aria-label="設定" onClick={() => setPanel({ kind: 'settings' })}>⋯</button>
        </div>
      </header>

      <main key={`${view}${view === 'month' ? cursor.slice(0, 7) : weekStart(cursor)}${visit}`} className={slide}
        onTouchStart={(e) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }}
        onTouchEnd={(e) => swipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}>
        {view === 'month'
          ? <MonthView events={events} holidays={holidays} cursor={cursor} now={now} onDay={(day) => setPanel({ kind: 'day', day })} />
          : <WeekView events={events} holidays={holidays} cursor={cursor} now={now} onPick={(o) => edit(o)} onAdd={(d) => add(d)} />}
      </main>

      <footer className="bottom">
        <button className="pill next" onClick={() => up && edit(up.occ)} disabled={!up}>
          <small>{offline ? '離線，顯示上次的資料' : !up ? '接下來兩個月' : up.state === 'now' ? '進行中' : `下一個・${up.occ.start === now.date ? '' : `${monthDay(up.occ.start)} 週${WEEKDAYS[weekday(up.occ.start)]} `}${timeLabel(up.occ, up.occ.start).join('–')}`}</small>
          <span className={up && linesNeeded(up.occ.event.title, 150, 16) > 1 ? 'long' : undefined}>{up ? up.occ.event.title : '沒有行程'}</span>
        </button>
        <button className="pill plus" aria-label="搜尋" onClick={() => { setQuery(''); setPanel({ kind: 'search' }) }}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20" /></svg>
        </button>
        <button className="pill plus" aria-label="新增行程" onClick={() => add(inView ? now.date : view === 'month' ? addMonths(cursor, 0) : weekStart(cursor))}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M12 4v16M4 12h16" /></svg>
        </button>
      </footer>

      {panel?.kind === 'day' && (
        <Sheet key={panel.day} label={`${monthDay(panel.day)}的行程`} onClose={back}>
          <header className="bar-top"><button onClick={back}>{panel.back ? '返回' : '關閉'}</button><h2>{monthDay(panel.day)} 週{WEEKDAYS[weekday(panel.day)]}{holidays[panel.day] && <small>{holidays[panel.day]}</small>}</h2><button className="strong" onClick={() => add(panel.day, panel)}>新增</button></header>
          <div className="items day"><DayEvents occs={expand(events, panel.day, panel.day)} day={panel.day} now={now} onPick={(o) => edit(o, panel)} /></div>
          {!expand(events, panel.day, panel.day).length && <p className="empty">這天沒有行程</p>}
        </Sheet>
      )}
      {panel?.kind === 'form' && <EventForm key={panel.occ?.event.id ?? 'new'} occ={panel.occ} day={panel.day} now={now} onClose={back} onSaved={async (done) => { await refresh(); setToast(done) }} />}
      {panel?.kind === 'search' && <Search events={events} query={query} now={now} onQuery={setQuery} onPick={(day) => { setSlide(''); setCursor(day); setPanel({ kind: 'day', day, back: panel }) }} onClose={() => setPanel(null)} />}
      {panel?.kind === 'settings' && <Settings events={events} onClose={() => setPanel(null)} onSignedOut={() => { setPanel(null); setEvents([]); setGate('out') }} />}
      {toast && <Toast text={toast.text} onDone={clearToast} onGo={toast.day && !panel && !visible(toast.day) ? () => { setSlide(''); setCursor(toast.day!); setToast(null) } : undefined} />}
    </div>
  )
}
