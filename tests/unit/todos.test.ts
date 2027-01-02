import { dueTodos, hearTodo, sortTodos, tick, todoWhen, type Todo } from '@/lib/todos'

const now = { date: '2027-01-11', time: '10:00' } // 週一
const todo = (o: Partial<Todo> = {}): Todo => ({ id: 'a', title: '買牛奶', due_date: null, due_time: null, repeat: null, created_at: '2027-01-01T00:00:00Z', done_at: null, ...o })
const AT = '2027-01-11T02:00:00Z'

describe('打勾', () => {
  test('一次的就完成，再按一次不會變，取消就回來', () => {
    const done = tick(todo(), true, null, now.date, AT)
    expect(done).toEqual(todo({ done_at: AT }))
    expect(tick(done, true, null, now.date, '2027-02-02T00:00:00Z')).toEqual(done)
    expect(tick(done, false, null, now.date, AT)).toEqual(todo())
  })
  test.each([
    ['day', '2027-01-11', '2027-01-12'], ['week', '2027-01-11', '2027-01-18'], ['month', '2027-01-11', '2027-02-11'], ['year', '2027-01-11', '2028-01-11'],
    ['month', '2027-01-31', '2027-03-31'], // 二月沒有 31 號，跟行程一樣跳過
    ['day', '2027-01-08', '2027-01-11'], // 過期好幾天，直接排到今天
    ['week', '2026-12-28', '2027-01-11'], ['month', '2026-10-05', '2027-02-05'], ['month', '2027-02-05', '2027-03-05'],
  ] as const)('重複的排到下一次：%s %s → %s', (repeat, due_date, next) => {
    const t = todo({ repeat, due_date })
    const done = tick(t, true, due_date, now.date, AT)
    expect(done).toEqual({ ...t, due_date: next, done_at: AT })
    expect(tick(done, true, due_date, now.date, AT)).toEqual(done) // 同一次重送，不會多跳一次
    expect(tick(done, false, due_date, now.date, AT)).toEqual(t)
  })
})

test('排順序：有日期的照時間，沒日期的照加入的順序；剛做完、下一次還沒到的另外放', () => {
  const list = [
    todo({ id: 'none2', created_at: '2027-01-03T00:00:00Z' }), todo({ id: 'none1' }), todo({ id: 'later', due_date: '2027-01-20' }),
    todo({ id: 'today9', due_date: '2027-01-11', due_time: '09:00' }), todo({ id: 'today', due_date: '2027-01-11' }), todo({ id: 'rest', due_date: '2027-02-05', repeat: 'month', done_at: AT }),
    todo({ id: 'back', due_date: '2027-01-11', due_time: '23:00', repeat: 'day', done_at: AT }), todo({ id: 'old', done_at: '2027-01-02T00:00:00Z' }), todo({ id: 'new', done_at: AT }),
  ]
  const { open, resting, done } = sortTodos(list, now.date)
  expect(open.map((t) => t.id)).toEqual(['today', 'today9', 'back', 'later', 'none1', 'none2'])
  expect(resting.map((t) => t.id)).toEqual(['rest'])
  expect(done.map((t) => t.id)).toEqual(['new', 'old'])
})

test('寫出日期和重複，過期的要看得出來', () => {
  expect(todoWhen(todo(), now)).toEqual({ text: '', late: false })
  expect(todoWhen(todo({ due_date: '2027-01-11', due_time: '09:00' }), now)).toEqual({ text: '今天 09:00', late: true })
  expect(todoWhen(todo({ due_date: '2027-01-11' }), now)).toEqual({ text: '今天', late: false })
  expect(todoWhen(todo({ due_date: '2027-01-12', repeat: 'day' }), now)).toEqual({ text: '明天・每天', late: false })
  expect(todoWhen(todo({ due_date: '2027-01-10' }), now)).toEqual({ text: '昨天', late: true })
  expect(todoWhen(todo({ due_date: '2028-02-05', repeat: 'month' }), now)).toEqual({ text: '2028年2月5日 週六・每月5號', late: false })
})

describe('直接打一句話', () => {
  test.each([
    ['買牛奶', { title: '買牛奶', due_date: null, due_time: null, repeat: null }],
    ['明天下午三點寄包裹', { title: '寄包裹', due_date: '2027-01-12', due_time: '15:00', repeat: null }],
    ['每月5號繳管理費', { title: '繳管理費', due_date: '2027-02-05', due_time: null, repeat: 'month' }],
    ['每天晚上九點吃藥', { title: '吃藥', due_date: '2027-01-11', due_time: '21:00', repeat: 'day' }],
    ['每週三倒垃圾', { title: '倒垃圾', due_date: '2027-01-13', due_time: null, repeat: 'week' }],
  ])('%s', (text, want) => expect(hearTodo(text, now)).toEqual(want))
  test('存不了的重複方式就照原文，不要默默改掉', () => {
    expect(hearTodo('每週一三五運動', now)).toMatchObject({ title: '每週一三五運動', repeat: null, due_date: null })
  })
})

test('到時間就提醒；沒寫時間的早上九點提醒；做完的不提醒', () => {
  const list = [todo({ id: 'x', due_date: '2027-01-11', due_time: '10:00' }), todo({ id: 'y', due_date: '2027-01-11' }), todo({ id: 'z', due_date: '2027-01-11', due_time: '10:00', done_at: AT }), todo({ id: 'w', due_date: '2027-01-11', due_time: '09:40' })]
  expect(dueTodos(list, now)).toEqual([{ todo: list[0], at: '2027-01-11 10:00' }])
  expect(dueTodos(list, { ...now, time: '09:00' }).map((d) => d.todo.id)).toEqual(['y'])
})
