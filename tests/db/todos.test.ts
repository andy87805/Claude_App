import type { PGlite } from '@electric-sql/pglite'
import { call, openDb } from './open'

const ID = '00000000-0000-4000-8000-000000000001'
let db: PGlite
let token: string
const key = async (kind: string) => (await call(db, 'new_key', { token, kind })).key
const save = (o: object = {}, t = token) => call(db, 'save_todo', { token: t, todo: { id: ID, title: '買牛奶', due_date: null, due_time: null, repeat: null, created_at: '2027-01-01T00:00:00Z', done_at: null, ...o } })
const list = (t = token) => call(db, 'list_todos', { token: t })

beforeAll(async () => { db = await openDb() })
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec(`truncate private.setup, private.account, private.tokens, private.todos, private.push, private.devices; insert into private.setup (code_hash) values (private.hash('開通碼'))`)
  token = (await call(db, 'set_up', { code: '開通碼', password: '測試用的密碼123' })).token
})

test('同一個編號存兩次是修改，建立時間不變；刪掉後可以存回來', async () => {
  await save({ title: '  買牛奶 ' })
  await save({ title: '繳管理費', due_date: '2027-02-05', due_time: '09:30', repeat: 'month', created_at: '2028-01-01T00:00:00Z' })
  const [only, ...rest] = await list()
  expect(rest).toEqual([])
  expect(only).toMatchObject({ id: ID, title: '繳管理費', due_date: '2027-02-05', due_time: '09:30', repeat: 'month', done_at: null })
  expect(new Date(only.created_at).toISOString()).toBe('2027-01-01T00:00:00.000Z')
  await call(db, 'delete_todo', { token, todo_id: ID })
  await call(db, 'delete_todo', { token, todo_id: ID })
  expect(await list()).toEqual([])
  await save()
  expect(await list()).toHaveLength(1)
})
test('不合理的存不進去', async () => {
  for (const bad of [{ title: ' ' }, { due_time: '09:00' }, { repeat: 'month' }, { repeat: 'hour', due_date: '2027-01-01' }, { title: 'x'.repeat(201) }]) await expect(save(bad)).rejects.toMatchObject({ code: '23514' })
})
test('做完一個月以上的不再列出', async () => {
  await save({ done_at: new Date(Date.now() - 40 * 86_400_000).toISOString() })
  expect(await list()).toEqual([])
  await save({ done_at: new Date().toISOString() })
  expect(await list()).toHaveLength(1)
})
test('Claude 的金鑰只能看和打勾，不能改名稱、新增或刪除', async () => {
  await save()
  const claude = await key('claude')
  expect(await list(claude)).toHaveLength(1)
  await call(db, 'tick_todo', { token: claude, todo_id: ID, due_date: '2027-05-05', done_at: '2027-01-11T02:00:00Z' })
  expect((await list())[0]).toMatchObject({ due_date: null, done_at: expect.any(String) }) // 不重複的，日期不會被改
  await call(db, 'tick_todo', { token: claude, todo_id: ID, due_date: null, done_at: null })
  expect((await list())[0].done_at).toBeNull()
  await expect(save({}, claude)).rejects.toMatchObject({ code: 'PT401' })
  await expect(call(db, 'delete_todo', { token: claude, todo_id: ID })).rejects.toMatchObject({ code: 'PT401' })
  await expect(call(db, 'tick_todo', { token: claude, todo_id: '00000000-0000-4000-8000-000000000009', due_date: null, done_at: null })).rejects.toMatchObject({ code: 'PT404' })
})
test('其他金鑰都看不到', async () => {
  for (const kind of ['widget', 'siri', 'feed']) {
    const k = await key(kind)
    await expect(list(k)).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'tick_todo', { token: k, todo_id: ID, due_date: null, done_at: null })).rejects.toMatchObject({ code: 'PT401' })
  }
})
