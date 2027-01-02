import { addDays, addMinutes, dayOfMonth, diffDays, makeDate, WEEKDAYS, weekday, type Moment } from '@/lib/dates'
import { LATE, repeatLabel, type Repeat } from '@/lib/events'
import type { Prefs } from '@/lib/prefs'
import { hear } from '@/lib/speech'

/** 提醒事項。重複的做完後 due_date 直接變成下一次，done_at 是上一次做完的時間 */
export type Todo = { id: string; title: string; due_date: string | null; due_time: string | null; repeat: Repeat | null; created_at: string; done_at: string | null }
type Said = Pick<Todo, 'title' | 'due_date' | 'due_time' | 'repeat'>

/** 下一次是哪天：在這一次之後，而且還沒過去 */
function nextDue(due: string, repeat: Repeat, today: string): string {
  const [y, m] = due.split('-').map(Number)
  for (let n = 1; ; n++) {
    const months = m - 1 + n * (repeat === 'year' ? 12 : 1)
    const d = repeat === 'day' ? addDays(due, n) : repeat === 'week' ? addDays(due, n * 7) : makeDate(y + Math.floor(months / 12), (months % 12) + 1, dayOfMonth(due))
    if (d && d >= today) return d
  }
}

/** 打勾或取消。due 是按的時候看到的日期：重複的已經排到下一次，就不會再跳一次 */
export function tick(t: Todo, done: boolean, due: string | null, today: string, at: string): Todo {
  if (!t.repeat || !t.due_date) return { ...t, done_at: done ? t.done_at ?? at : null }
  if (!done) return { ...t, due_date: due ?? t.due_date, done_at: null }
  return due === t.due_date ? { ...t, due_date: nextDue(t.due_date, t.repeat, today), done_at: at } : t
}

/** open 是還沒做的；resting 是重複的、做完後下一次還沒到 */
export function sortTodos(todos: Todo[], today: string): { open: Todo[]; resting: Todo[]; done: Todo[] } {
  const rests = (t: Todo) => !!t.repeat && !!t.done_at && t.due_date! > today
  const key = (t: Todo) => `${t.due_date ?? '9999'} ${t.due_time ?? ''}`
  const order = (a: Todo, b: Todo) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : Date.parse(a.created_at) - Date.parse(b.created_at))
  const left = todos.filter((t) => t.repeat || !t.done_at).sort(order)
  return { open: left.filter((t) => !rests(t)), resting: left.filter(rests), done: todos.filter((t) => !t.repeat && t.done_at).sort((a, b) => Date.parse(b.done_at!) - Date.parse(a.done_at!)) }
}

export function sayDue(due: string, today: string): string {
  const year = due.slice(0, 4) === today.slice(0, 4) ? '' : `${due.slice(0, 4)}年`
  return { '-1': '昨天', 0: '今天', 1: '明天' }[diffDays(today, due)] ?? `${year}${Number(due.slice(5, 7))}月${dayOfMonth(due)}日 週${WEEKDAYS[weekday(due)]}`
}
/** 名稱下面那行字 */
export function todoWhen(t: Pick<Todo, 'due_date' | 'due_time' | 'repeat'>, now: Moment): { text: string; late: boolean } {
  if (!t.due_date) return { text: '', late: false }
  const day = `${sayDue(t.due_date, now.date)}${t.due_time ? ` ${t.due_time}` : ''}`
  return {
    text: t.repeat ? `${day}・${repeatLabel({ repeat: t.repeat, repeat_every: 1, repeat_days: null, start_date: t.due_date })}` : day,
    late: t.due_date < now.date || (t.due_date === now.date && !!t.due_time && t.due_time < now.time),
  }
}

/** 「明天下午三點寄包裹」。跟行程用同一套規則；沒說日期、時間、重複的就是單純一句話 */
export function hearTodo(text: string, now: Moment, prefs?: Prefs): Said {
  const plain: Said = { title: text.trim(), due_date: null, due_time: null, repeat: null }
  const e = hear(text, now, now.date, prefs)?.event
  if (!e) return plain
  // 換一個預設的日期結果也跟著變，代表句子裡沒有說日期
  const dated = e.start_date === hear(text, now, addDays(now.date, 40), prefs)?.event.start_date
  const odd = e.repeat_every > 1 || (e.repeat_days?.length ?? 0) > 1 || e.repeat_until
  if (odd || (!dated && !e.start_time && !e.repeat)) return plain
  return { title: e.title, due_date: e.start_date, due_time: e.start_time, repeat: e.repeat }
}

const MORNING = '09:00' // 只有日期的，早上提醒
/** 現在該送出的提醒 */
export function dueTodos(todos: Todo[], now: Moment): { todo: Todo; at: string }[] {
  const oldest = addMinutes(now.date, now.time, -LATE)
  return todos.flatMap((todo) => {
    const at = `${todo.due_date} ${todo.due_time ?? MORNING}`
    return !todo.due_date || (todo.done_at && !todo.repeat) || at <= oldest || at > `${now.date} ${now.time}` ? [] : [{ todo, at }]
  })
}
