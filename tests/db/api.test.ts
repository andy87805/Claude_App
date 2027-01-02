import type { PGlite } from '@electric-sql/pglite'
import { call, openDb } from './open'

const PASSWORD = '測試用的密碼123'
let db: PGlite
let token: string
const draft = (o = {}) => ({
  title: '看牙醫', start_date: '2027-01-11', end_date: '2027-01-11', start_time: '15:00', end_time: null,
  category: 'life', note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: 30, mark: null, since: null, ...o,
})
const save = (event: object, id: string | null = null, t = token) => call(db, 'save_event', { token: t, event, event_id: id })
const list = (t = token) => call(db, 'list_events', { token: t })

beforeAll(async () => { db = await openDb() })
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec(`truncate private.setup, private.account, private.tokens, private.events, private.push, private.devices, private.reminded, private.prefs`)
  await db.query(`insert into private.setup (code_hash) values (private.hash('開通碼'))`)
  token = (await call(db, 'set_up', { code: '開通碼', password: PASSWORD })).token
})

describe('開通和登入', () => {
  test('開通碼只能用一次', async () => {
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect(await call(db, 'set_up', { code: '開通碼', password: '另一個密碼12345' })).toEqual({ error: 'code' })
    expect(await call(db, 'needs_setup')).toBe(false)
  })
  test('開通碼錯誤或密碼太短時不會開通', async () => {
    await db.exec(`truncate private.account; insert into private.setup (code_hash) values (private.hash('新的碼'))`)
    expect(await call(db, 'needs_setup')).toBe(true)
    expect(await call(db, 'set_up', { code: '猜的', password: PASSWORD })).toEqual({ error: 'code' })
    expect(await call(db, 'set_up', { code: '新的碼', password: '1234567' })).toEqual({ error: 'short' })
    expect(await call(db, 'needs_setup')).toBe(true)
  })
  test('密碼對才給登入憑證，每次都不同', async () => {
    const a = await call(db, 'sign_in', { password: PASSWORD })
    expect(a.token).not.toBe(token)
    expect(await list(a.token)).toEqual([])
    expect(await call(db, 'sign_in', { password: '錯的' })).toEqual({ error: 'wrong' })
  })
  test('連續猜錯 10 次就鎖 15 分鐘，已登入的不受影響', async () => {
    for (let i = 0; i < 10; i++) await call(db, 'sign_in', { password: '錯的' })
    expect(await call(db, 'sign_in', { password: PASSWORD })).toEqual({ error: 'locked' })
    expect(await list()).toEqual([])
    await db.query(`update private.account set locked_until = now() - interval '1 second'`)
    expect(await call(db, 'sign_in', { password: PASSWORD })).toHaveProperty('token')
  })
  test('登出後憑證失效', async () => {
    await call(db, 'sign_out', { token })
    await expect(list()).rejects.toMatchObject({ code: 'PT401' })
  })
  test('換密碼後，其他裝置要重新登入', async () => {
    const other = (await call(db, 'sign_in', { password: PASSWORD })).token
    expect(await call(db, 'change_password', { token, old_password: '錯的', new_password: '新的密碼99999' })).toEqual({ error: 'wrong' })
    expect(await call(db, 'change_password', { token, old_password: PASSWORD, new_password: '新的密碼99999' })).toEqual({ ok: true })
    await expect(list(other)).rejects.toMatchObject({ code: 'PT401' })
    expect(await list()).toEqual([])
    expect(await call(db, 'sign_in', { password: '新的密碼99999' })).toHaveProperty('token')
  })
})

describe('權限', () => {
  test('沒有憑證讀不到，也不能直接碰資料表', async () => {
    await expect(list('亂猜')).rejects.toMatchObject({ code: 'PT401' })
    await expect(db.transaction(async (tx) => {
      await tx.query('set local role anon')
      await tx.query('select * from private.events')
    })).rejects.toThrow(/permission denied/)
  })
  test('資料庫裡找不到憑證和密碼的原文', async () => {
    const { rows } = await db.query<{ t: string }>(`select (select string_agg(x::text, '') from private.tokens x) || (select string_agg(x::text, '') from private.account x) as t`)
    expect(rows[0].t).not.toContain(token)
    expect(rows[0].t).not.toContain(PASSWORD)
  })
  test('小工具的金鑰只能讀', async () => {
    const { key } = await call(db, 'new_key', { token, kind: 'widget' })
    await save(draft())
    expect(await list(key)).toHaveLength(1)
    await expect(save(draft(), null, key)).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'new_key', { token: key, kind: 'siri' })).rejects.toMatchObject({ code: 'PT401' })
  })
  test('Siri 的金鑰只能新增，不能讀、改、刪', async () => {
    const { key } = await call(db, 'new_key', { token, kind: 'siri' })
    const { id } = await save(draft(), null, key)
    await expect(list(key)).rejects.toMatchObject({ code: 'PT401' })
    await expect(save(draft({ title: '改掉' }), id, key)).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'delete_event', { token: key, event_id: id })).rejects.toMatchObject({ code: 'PT401' })
  })
  test('重新產生或停用金鑰後，舊的失效', async () => {
    const old = (await call(db, 'new_key', { token, kind: 'widget' })).key
    const key = (await call(db, 'new_key', { token, kind: 'widget' })).key
    await expect(list(old)).rejects.toMatchObject({ code: 'PT401' })
    expect((await call(db, 'list_keys', { token })).map((k: any) => k.kind)).toEqual(['widget'])
    await call(db, 'revoke_key', { token, kind: 'widget' })
    await expect(list(key)).rejects.toMatchObject({ code: 'PT401' })
    expect(await call(db, 'list_keys', { token })).toEqual([])
  })
  test('不能用 new_key 產生登入憑證', async () => {
    await expect(call(db, 'new_key', { token, kind: 'session' })).rejects.toThrow()
  })
})

describe('行程', () => {
  test('新增後讀回來一樣', async () => {
    const saved = await save(draft({ note: '帶健保卡' }))
    expect(saved).toEqual({ id: expect.any(String), skips: [], ...draft({ note: '帶健保卡' }) })
    expect(await list()).toEqual([saved])
  })
  test('修改和刪除', async () => {
    const { id } = await save(draft())
    expect(await save(draft({ title: '洗牙', start_time: null }), id)).toMatchObject({ id, title: '洗牙', start_time: null })
    await call(db, 'delete_event', { token, event_id: id })
    expect(await list()).toEqual([])
    await expect(save(draft(), id)).rejects.toMatchObject({ code: 'PT404' })
  })
  test.each([
    ['沒有名稱', { title: '  ' }], ['結束早於開始', { end_date: '2027-01-10' }], ['同一天結束時間早於開始時間', { end_time: '14:00' }],
    ['只有結束時間', { start_time: null, end_time: '14:00' }], ['分類格式不對', { category: 'X!' }], ['重複方式不存在', { repeat: 'hour' }],
    ['星期幾不存在', { repeat: 'week', repeat_days: [7] }], ['不是每週卻選了星期幾', { repeat: 'day', repeat_days: [1] }], ['沒選星期幾', { repeat: 'week', repeat_days: [] }],
  ])('擋下不合理的資料：%s', async (_, o) => {
    await expect(save(draft(o))).rejects.toMatchObject({ code: expect.stringMatching(/^23/) })
  })
  test('重複行程只刪一次', async () => {
    const { id } = await save(draft({ repeat: 'week' }))
    await call(db, 'skip_event', { token, event_id: id, on_date: '2027-01-18', replacement: null })
    await call(db, 'skip_event', { token, event_id: id, on_date: '2027-01-18', replacement: null })
    expect((await list())[0].skips).toEqual(['2027-01-18'])
  })
  test('重複行程只改一次：原本那次拿掉，另外新增一筆', async () => {
    const { id } = await save(draft({ repeat: 'week' }))
    await call(db, 'skip_event', { token, event_id: id, on_date: '2027-01-18', replacement: draft({ start_date: '2027-01-19', end_date: '2027-01-19', repeat: 'week' }) })
    const all = await list()
    expect(all).toHaveLength(2)
    expect(all.find((e: any) => e.id === id).skips).toEqual(['2027-01-18'])
    expect(all.find((e: any) => e.id !== id)).toMatchObject({ start_date: '2027-01-19', repeat: null })
  })
  test('整個系列換日期時，刪掉的那幾次跟著移動；改成不重複就清掉', async () => {
    const { id } = await save(draft({ repeat: 'week' }))
    await call(db, 'skip_event', { token, event_id: id, on_date: '2027-01-18', replacement: null })
    expect(await save(draft({ repeat: 'week', start_date: '2027-01-12', end_date: '2027-01-12' }), id)).toMatchObject({ skips: ['2027-01-19'] })
    expect(await save(draft(), id)).toMatchObject({ skips: [] })
  })
  test('每兩週、好幾天、提醒都存得住，只改一次的那筆不重複', async () => {
    const e = { repeat: 'week', repeat_every: 2, repeat_days: [1, 3], remind: 60 }
    const { id } = await save(draft(e))
    expect((await list())[0]).toMatchObject(e)
    await call(db, 'skip_event', { token, event_id: id, on_date: '2027-01-13', replacement: draft({ ...e, title: '改這次' }) })
    expect((await list()).find((x: any) => x.id !== id)).toMatchObject({ title: '改這次', repeat: null, repeat_every: 1, repeat_days: null, remind: 60 })
  })
  test('網頁算好的 skips 直接存', async () => {
    const { id } = await save(draft({ repeat: 'week' }))
    expect(await save({ ...draft({ repeat: 'week', repeat_days: [2] }), skips: ['2027-01-19'] }, id)).toMatchObject({ skips: ['2027-01-19'], repeat_days: [2] })
  })
  test('舊版網頁不會送新的欄位：新增用預設，修改保留原本的', async () => {
    const { repeat_every: _e, repeat_days: _d, remind: _r, ...old } = draft({ repeat: 'week' })
    expect(await save(old)).toMatchObject({ repeat_every: 1, repeat_days: null, remind: 30 })
    expect(await save({ ...old, start_time: null })).toMatchObject({ remind: null })
    const { id } = await save(draft({ repeat: 'week', repeat_every: 2, repeat_days: [1, 3], remind: 60 }))
    expect(await save({ ...old, title: '改名' }, id)).toMatchObject({ title: '改名', repeat_every: 2, repeat_days: [1, 3], remind: 60 })
    expect(await save({ ...old, repeat: null }, id)).toMatchObject({ repeat_every: 1, repeat_days: null })
  })
})

describe('最近刪除', () => {
  const trash = () => call(db, 'list_deleted', { token })
  test('刪掉的看不到，可以救回來', async () => {
    const saved = await save(draft())
    await call(db, 'delete_event', { token, event_id: saved.id })
    expect(await list()).toEqual([])
    expect(await trash()).toEqual([saved])
    await call(db, 'restore_event', { token, event_id: saved.id, on_date: null })
    expect(await list()).toEqual([saved])
    expect(await trash()).toEqual([])
  })
  test('救回重複行程裡刪掉的那一次', async () => {
    const { id } = await save(draft({ repeat: 'week' }))
    for (const d of ['2027-01-18', '2027-01-25']) await call(db, 'skip_event', { token, event_id: id, on_date: d, replacement: null })
    await call(db, 'restore_event', { token, event_id: id, on_date: '2027-01-18' })
    expect((await list())[0].skips).toEqual(['2027-01-25'])
  })
  test('超過 30 天的不再列出；只有登入的人看得到', async () => {
    const { id } = await save(draft())
    await call(db, 'delete_event', { token, event_id: id })
    await db.exec(`update private.events set deleted_at = now() - interval '31 days'`)
    expect(await trash()).toEqual([])
    const { key } = await call(db, 'new_key', { token, kind: 'claude' })
    await expect(call(db, 'list_deleted', { token: key })).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'restore_event', { token: key, event_id: id })).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'delete_event', { token: key, event_id: id })).rejects.toMatchObject({ code: 'PT401' })
  })
})

describe('離線補傳', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  test('同一筆送兩次只會有一筆，id 用手機編的', async () => {
    expect(await save({ ...draft(), id })).toMatchObject({ id })
    await save({ ...draft(), id })
    expect(await list()).toHaveLength(1)
  })
  test('只改一次的送兩次也一樣；刪掉後再送不會復活', async () => {
    const week = await save(draft({ repeat: 'week' }))
    const skip = () => call(db, 'skip_event', { token, event_id: week.id, on_date: '2027-01-18', replacement: { ...draft({ title: '改這次' }), id } })
    await skip(); await skip()
    expect(await list()).toHaveLength(2)
    await call(db, 'delete_event', { token, event_id: id })
    await skip()
    expect(await list()).toHaveLength(1)
  })
})

describe('共用設定', () => {
  const cat = (id: string) => ({ id, name: id, color: 'red' })
  const put = (o: object, t = token) => call(db, 'save_prefs', { token: t, prefs: { categories: [cat('work'), cat('kid'), cat('other')], remind: 60, remind_all_day: 240, monday: true, theme: 'mint', ...o } })
  test('存了讀得到，金鑰只能讀', async () => {
    expect(await call(db, 'get_prefs', { token })).toBe(null)
    await put({})
    const { key } = await call(db, 'new_key', { token, kind: 'siri' })
    expect(await call(db, 'get_prefs', { token: key })).toMatchObject({ remind: 60, monday: true })
    await expect(put({}, key)).rejects.toMatchObject({ code: 'PT401' })
    await expect(call(db, 'get_prefs', { token: 'x' })).rejects.toMatchObject({ code: 'PT401' })
  })
  test('沒送提醒的新行程，用設定的預設', async () => {
    const { remind: _r, ...old } = draft()
    await put({})
    expect((await save(old)).remind).toBe(60)
    expect((await save({ ...old, start_time: null })).remind).toBe(240)
    await put({ remind: null })
    expect((await save(old)).remind).toBe(null)
  })
  test('刪掉分類，那一類的行程改成「其他」，沒有「其他」就改成最後一類', async () => {
    await save(draft({ category: 'sport' }))
    await save(draft({ category: 'work' }))
    await put({})
    expect((await list()).map((e: any) => e.category).sort()).toEqual(['other', 'work'])
    await put({ categories: [cat('kid'), cat('fun')] })
    expect((await list()).map((e: any) => e.category)).toEqual(['fun', 'fun'])
  })
  test.each([['沒有分類', { categories: [] }], ['太多', { categories: Array.from({ length: 13 }, (_, i) => cat(`c${i}`)) }]])('擋下不合理的設定：%s', async (_, o) => {
    await expect(put(o)).rejects.toMatchObject({ code: '23514' })
  })
})

describe('歲數和週年', () => {
  test('每年重複的才能有，改成不重複就清掉', async () => {
    const { id } = await save(draft({ repeat: 'year', mark: 'age', since: 1967 }))
    expect((await list())[0]).toMatchObject({ mark: 'age', since: 1967 })
    await expect(save(draft({ mark: 'age', since: 1967 }))).rejects.toMatchObject({ code: '23514' })
    await expect(save(draft({ repeat: 'year', mark: 'age' }))).rejects.toMatchObject({ code: '23514' })
    const { mark: _m, since: _s, ...old } = draft({ repeat: 'year' })
    expect(await save(old, id)).toMatchObject({ mark: 'age' })
    expect(await save({ ...old, repeat: null }, id)).toMatchObject({ mark: null, since: null })
  })
})

describe('Siri 建分類', () => {
  const pet = { id: 'pet', name: '寵物', color: 'orange' }
  const base = { categories: [{ id: 'work', name: '工作', color: 'red' }, { id: 'other', name: '其他', color: 'amber' }], remind: 30, remind_all_day: null, monday: false, theme: 'white' }
  const names = async (t = token) => (await call(db, 'get_prefs', { token: t }))?.categories.map((c: { name: string }) => c.name)
  test('沒改過設定時用預設的再加一類；重複說不會多一類', async () => {
    const { key } = await call(db, 'new_key', { token, kind: 'siri' })
    expect((await call(db, 'add_category', { token: key, category: pet, base })).map((c: { id: string }) => c.id)).toEqual(['work', 'other', 'pet'])
    await call(db, 'add_category', { token: key, category: pet, base })
    await call(db, 'add_category', { token: key, category: { ...pet, id: 'x1' }, base })
    expect(await names()).toEqual(['工作', '其他', '寵物'])
  })
  test('只加分類，別的設定不動；滿 12 個就不加', async () => {
    const { key } = await call(db, 'new_key', { token, kind: 'siri' })
    const categories = Array.from({ length: 11 }, (_, i) => ({ id: `c${i}`, name: `第${i}類`, color: 'red' }))
    await call(db, 'save_prefs', { token, prefs: { ...base, categories, remind: 60, monday: true, theme: 'mint' } })
    await call(db, 'add_category', { token: key, category: pet, base })
    await call(db, 'add_category', { token: key, category: { id: 'car', name: '車子', color: 'gray' }, base })
    const prefs = await call(db, 'get_prefs', { token })
    expect(prefs).toMatchObject({ remind: 60, monday: true, theme: 'mint' })
    expect(prefs.categories).toHaveLength(12)
    expect(prefs.categories.at(-1)).toEqual(pet)
  })
  test('別的金鑰不能用，名稱不合理也不行', async () => {
    for (const kind of ['widget', 'claude', 'feed']) {
      const { key } = await call(db, 'new_key', { token, kind })
      await expect(call(db, 'add_category', { token: key, category: pet, base })).rejects.toMatchObject({ code: 'PT401' })
    }
    const { key } = await call(db, 'new_key', { token, kind: 'siri' })
    await expect(call(db, 'add_category', { token: key, category: { ...pet, name: ' ' }, base })).rejects.toMatchObject({ code: 'PT400' })
    await expect(call(db, 'add_category', { token: key, category: { name: '寵物' }, base })).rejects.toMatchObject({ code: 'PT400' })
    expect(await names()).toBeUndefined()
  })
})
