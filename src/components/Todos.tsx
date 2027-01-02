'use client'
import { useState } from 'react'
import type { TodoChange } from '@/lib/changes'
import { explain } from '@/lib/client'
import type { Moment } from '@/lib/dates'
import type { CalEvent, Repeat } from '@/lib/events'
import { hearTodo, sayDue, sortTodos, tick, todoWhen, type Todo } from '@/lib/todos'
import { Ask } from './Ask'
import type { Saved } from './EventForm'
import { Check, Icon, ICONS, Options } from './kit'
import { usePrefs } from './prefs'
import { PushSwitch } from './PushSwitch'
import { Sheet } from './Sheet'
import { Unfold } from './Unfold'
import { Calendar, Clock, shortDay } from './When'

const STAY = 1600 // 打勾後多留一下，看得到勾起來，也來得及取消
type OnChange = (c: TodoChange, done?: Saved) => Promise<void>

type ListProps = { todos: Todo[]; now: Moment; onPick: (t: Todo) => void; onChange: OnChange; onClose: () => void }
export function TodoList({ todos, now, onPick, onChange, onClose }: ListProps) {
  const prefs = usePrefs()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [just, setJust] = useState<Todo[]>([]) // 剛打勾的，打勾前的樣子
  const heard = hearTodo(text, now, prefs)
  const hint = heard.due_date ? `${heard.title}，${todoWhen(heard, now).text}` : ''
  const send = (c: TodoChange, done?: Saved) => { setError(''); return onChange(c, done).catch((e) => { setError(explain(e)); throw e }) }
  const add = async () => {
    if (!heard.title) return
    const was = text
    setText('')
    await send({ kind: 'todo', todo: { ...heard, id: crypto.randomUUID(), created_at: new Date().toISOString(), done_at: null } }).catch(() => setText(was))
  }
  const back = (t: Todo) => setJust((l) => l.filter((x) => x.id !== t.id))
  const check = (t: Todo) => {
    if (just.some((x) => x.id === t.id)) { back(t); return send({ kind: 'todo', todo: t }, { text: '已取消完成' }).catch(() => {}) }
    const next = tick(t, true, t.due_date, now.date, new Date().toISOString())
    setJust((l) => [...l, t])
    const sent = send({ kind: 'todo', todo: next }, { text: `已完成：${t.title}${t.repeat ? `，下次${sayDue(next.due_date!, now.date)}` : ''}`, undo: true })
    return Promise.all([sent, new Promise((r) => setTimeout(r, STAY))]).catch(() => {}).then(() => back(t))
  }
  const { open, resting, done } = sortTodos([...todos.filter((t) => !just.some((x) => x.id === t.id)), ...just], now.date)
  const row = (t: Todo, on: boolean, onRing?: () => void) => {
    const { text: when, late } = todoWhen(t, now)
    return (
      <li key={t.id} className={on ? 'todo on' : 'todo'}>
        {onRing && <button type="button" role="checkbox" aria-checked={on} aria-label={`完成：${t.title}`} className="ring" onClick={onRing}><i><Check /></i></button>}
        <button type="button" className="what" onClick={() => onPick(t)}><span>{t.title}</span>{when && !(on && t.done_at) && <small className={late && !on ? 'red' : undefined}>{when}</small>}</button>
        {t.repeat && <i className="again-mark" aria-hidden="true"><Icon d={ICONS.repeat} /></i>}
      </li>
    )
  }
  return (
    <Sheet label="提醒事項" tall onClose={onClose}>
      <header className="bar-top"><button onClick={onClose}>關閉</button><h2>提醒事項</h2><span /></header>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="quick" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input aria-label="新增提醒事項" placeholder="新增，例如「每月5號繳管理費」" maxLength={200} enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
        <button aria-label="加入" disabled={!heard.title}><Icon d={ICONS.plus} /></button>
      </form>
      {hint && <p className="hint">會存成：{hint}</p>}
      {open.length > 0 ? <ul className="group todos">{open.map((t) => row(t, just.some((x) => x.id === t.id), () => check(t)))}</ul> : <p className="empty">{todos.length ? '都做完了' : '還沒有提醒事項'}</p>}
      {resting.length > 0 && <section className="found"><h3>做完了，到時候會再出現</h3><ul className="group todos">{resting.map((t) => row(t, false))}</ul></section>}
      {done.length > 0 && (
        <details className="found past-todos"><summary><h3>已完成 {done.length} 個，留 30 天</h3></summary>
          <ul className="group todos">{done.map((t) => row(t, true, () => send({ kind: 'todo', todo: { ...t, done_at: null } }).catch(() => {})))}</ul>
        </details>
      )}
    </Sheet>
  )
}

const REPEATS: [string, string][] = [['', '不重複'], ['day', '每天'], ['week', '每週'], ['month', '每月'], ['year', '每年']]
type FormProps = { todo: Todo; events: CalEvent[]; holidays: Record<string, string>; now: Moment; onChange: OnChange; onClose: () => void }
export function TodoForm({ todo, events, holidays, now, onChange, onClose }: FormProps) {
  const [t, setT] = useState(todo)
  const [open, setOpen] = useState<'date' | 'time' | 'repeat' | null>(null)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (o: Partial<Todo>) => { setT({ ...t, ...o }); setError('') }
  const toggle = (f: typeof open) => setOpen(open === f ? null : f)
  const run = async (c: TodoChange, done: Saved) => {
    setBusy(true)
    try {
      await onChange(c, done)
      onClose()
    } catch (e) { setError(explain(e)); setBusy(false) }
  }
  const save = () => {
    const title = t.title.trim()
    if (!title) { setAsk(false); return setError('請輸入名稱。') }
    // 重複的拿掉重複後，上次做完的時間不算，不然會被當成已經做完
    run({ kind: 'todo', todo: { ...t, title, done_at: todo.repeat && !t.repeat ? null : t.done_at } }, { text: `已儲存：${title}` })
  }
  const day = t.due_date ? shortDay(t.due_date, now.date) : '沒有'
  return (
    <Sheet label="修改提醒事項" tall onClose={() => (JSON.stringify(t) === JSON.stringify(todo) ? onClose() : setAsk(true))}>
      <form onSubmit={(e) => e.preventDefault()}>
        <header className="bar-top">
          <button type="button" className="round" aria-label="取消" onClick={onClose}><Icon d={ICONS.close} /></button>
          <h2>修改提醒事項</h2>
          <button type="button" className="strong" disabled={busy} aria-label={busy ? '儲存中' : '儲存'} onClick={save}>{busy ? <i className="spin" /> : '儲存'}</button>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        {ask && (
          <Ask text="還沒儲存，要放棄嗎？">
            <button type="button" className="danger" onClick={onClose}>放棄</button>
            <button type="button" className="strong" disabled={busy} onClick={save}>儲存</button>
            <button type="button" onClick={() => setAsk(false)}>繼續編輯</button>
          </Ask>
        )}
        <div className="group name"><label className="title"><span className="hide">名稱</span>
          <input value={t.title} maxLength={200} enterKeyHint="done" onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } }} />
        </label></div>
        <div className="group">
          <div className="line"><span className={t.due_date ? 'disc lit' : 'disc'}><Icon d={ICONS.day} /></span><b>日期</b><button type="button" className="pick" aria-expanded={open === 'date'} aria-label={`日期：${day}`} onClick={() => toggle('date')}>{day}</button></div>
          {open === 'date' && (
            <Unfold>
              <div className="lengths"><button type="button" aria-pressed={!t.due_date} onClick={() => { set({ due_date: null, due_time: null, repeat: null }); setOpen(null) }}>不填日期</button></div>
              <Calendar events={events} holidays={holidays} today={now.date} value={t.due_date ?? now.date} onPick={(due_date) => set({ due_date })} />
            </Unfold>
          )}
          {t.due_date && <>
            <div className="line"><span className={t.due_time ? 'disc lit' : 'disc'}><Icon d={ICONS.clock} /></span><b>時間</b><button type="button" className="pick" aria-expanded={open === 'time'} aria-label={`時間：${t.due_time ?? '沒有'}`} onClick={() => toggle('time')}>{t.due_time ?? '沒有'}</button></div>
            {open === 'time' && (
              <Unfold>
                <div className="lengths"><button type="button" aria-pressed={!t.due_time} onClick={() => { set({ due_time: null }); setOpen(null) }}>不填時間</button></div>
                <Clock value={t.due_time} onPick={(due_time) => set({ due_time })} />
              </Unfold>
            )}
            <div className="line"><span className={t.repeat ? 'disc lit' : 'disc'}><Icon d={ICONS.repeat} /></span><b>重複</b><button type="button" className="pick" aria-expanded={open === 'repeat'} aria-label={`重複：${REPEATS.find(([r]) => r === (t.repeat ?? ''))![1]}`} onClick={() => toggle('repeat')}>{REPEATS.find(([r]) => r === (t.repeat ?? ''))![1]}</button></div>
            {open === 'repeat' && <Unfold><Options label="重複" items={REPEATS} value={t.repeat ?? ''} onPick={(r) => { set({ repeat: (r || null) as Repeat | null }); setOpen(null) }} /></Unfold>}
          </>}
        </div>
        {t.due_date && <><p className="note in">{t.due_time ? '時間到會通知。' : '當天早上 9 點會通知。'}</p><PushSwitch quiet /></>}
        <div className="acts"><button type="button" className="red" disabled={busy} onClick={() => run({ kind: 'drop', id: todo.id }, { text: `已刪除：${todo.title}`, undo: true })}><Icon d={ICONS.trash} />刪除</button></div>
      </form>
    </Sheet>
  )
}
