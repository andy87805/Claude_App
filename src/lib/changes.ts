import type { CalEvent, Draft } from '@/lib/events'
import type { Todo } from '@/lib/todos'

/** 對行程做的一次變更。沒有網路時整個存起來，之後照順序補送；每一種重送一次結果都一樣 */
export type Change =
  | { kind: 'add'; event: CalEvent }
  | { kind: 'edit'; event: CalEvent }
  | { kind: 'once'; id: string; date: string; event: CalEvent }
  | { kind: 'remove'; id: string; date?: string }
  | { kind: 'restore'; event: CalEvent; date?: string }

/** 對提醒事項做的一次變更：整筆存起來，或刪掉 */
export type TodoChange = { kind: 'todo'; todo: Todo } | { kind: 'drop'; id: string }
export const isTodo = (c: Change | TodoChange): c is TodoChange => c.kind === 'todo' || c.kind === 'drop'

/** 新行程的 id 由手機編，重送時資料庫才認得是同一筆 */
export const added = (d: Draft): CalEvent => ({ ...d, id: crypto.randomUUID(), skips: [] })
/** 重複行程裡單獨改過的那一次，自己不再重複 */
export const single = (d: Draft): Draft => ({ ...d, repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, mark: null, since: null })

const edit = (events: CalEvent[], id: string, how: (e: CalEvent) => CalEvent) => events.map((e) => (e.id === id ? how(e) : e))

export function applyChange(events: CalEvent[], c: Change): CalEvent[] {
  switch (c.kind) {
    case 'add': return [...events.filter((e) => e.id !== c.event.id), c.event]
    case 'edit': return edit(events, c.event.id, () => c.event)
    case 'once': return [...edit(events, c.id, (e) => ({ ...e, skips: [...new Set([...e.skips, c.date])] })).filter((e) => e.id !== c.event.id), c.event]
    case 'remove': return c.date ? edit(events, c.id, (e) => ({ ...e, skips: [...new Set([...e.skips, c.date!])] })) : events.filter((e) => e.id !== c.id)
    case 'restore': return c.date ? edit(events, c.event.id, (e) => ({ ...e, skips: e.skips.filter((d) => d !== c.date) })) : [...events.filter((e) => e.id !== c.event.id), c.event]
  }
}

/** 怎麼做才會回到變更之前。events 是變更之前的樣子 */
export function undo(events: CalEvent[], c: Change): Change[] {
  const was = events.find((e) => e.id === (c.kind === 'once' || c.kind === 'remove' ? c.id : c.event.id))
  if (c.kind === 'add') return [{ kind: 'remove', id: c.event.id }]
  if (!was) return []
  if (c.kind === 'edit') return [{ kind: 'edit', event: was }]
  if (c.kind === 'once') return [{ kind: 'remove', id: c.event.id }, { kind: 'restore', event: was, date: c.date }]
  if (c.kind === 'remove') return [{ kind: 'restore', event: was, date: c.date }]
  return [{ kind: 'remove', id: c.event.id, date: c.date }]
}

const todoId = (c: TodoChange) => (c.kind === 'todo' ? c.todo.id : c.id)
export function applyTodo(todos: Todo[], c: TodoChange): Todo[] {
  const rest = todos.filter((t) => t.id !== todoId(c))
  return c.kind === 'todo' ? [...rest, c.todo] : rest
}
export function undoTodo(todos: Todo[], c: TodoChange): TodoChange {
  const was = todos.find((t) => t.id === todoId(c))
  return was ? { kind: 'todo', todo: was } : { kind: 'drop', id: todoId(c) }
}
