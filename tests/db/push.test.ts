import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Snapshot } from '@/lib/types'
import { anon, call, create, enter, join, newTrip, newUser } from './helpers'
import { quote, sql } from './sql'

type On = { tomorrow?: boolean; soon?: boolean; edits?: boolean; quiet?: number[] }
const on = (u: SupabaseClient, which: On, endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`) =>
  call(u, 'set_push', { p_endpoint: endpoint, p_p256dh: `B${'A'.repeat(86)}`, p_auth: 'A'.repeat(22), p_tomorrow: which.tomorrow ?? false, p_soon: which.soon ?? false, p_edits: which.edits ?? false, ...(which.quiet && { p_quiet: which.quiet }) }).then(() => endpoint)
const uid = async (u: SupabaseClient) => (await u.auth.getUser()).data.user!.id
/** 假裝現在是 at，看這個人會收到什麼 */
async function tick(at: string, u: SupabaseClient) {
  sql(`select private.push_tick(${quote(at)})`)
  const id = quote(await uid(u))
  const got = sql(`select coalesce(json_agg(message order by id), '[]') from private.push_outbox where user_id = ${id}`)
  sql(`delete from private.push_outbox where user_id = ${id}`)
  return (JSON.parse(got) as { title: string; body: string; tag: string; url: string }[]).map((m) => ({ ...m, text: `${m.title}｜${m.body}` }))
}
const texts = async (at: string, u: SupabaseClient) => (await tick(at, u)).map((m) => m.text)

async function setup(tz = 'Asia/Tokyo') {
  const [a, b] = [await newUser(), await newUser()]
  const { password, people } = await newTrip(a, ['乙', '丙'])
  await enter(b, password, '乙')
  const tripId = await create(a, Object.values(people), { p_tz: tz })
  const get = () => call<Snapshot>(a, 'get_trip', { p_trip: tripId })
  const s = await get()
  const send = (op: unknown, u: SupabaseClient = a) => call<number>(u, 'apply_op', { p_trip: tripId, p_id: randomUUID(), p_op: op })
  let n = 0
  const add = async (day: number, name: string, more: object = {}, u: SupabaseClient = a) => {
    const id = randomUUID()
    await send({ t: 'stop.add', stop: { id, dayId: s.days[day]!.id, rank: `a${String.fromCharCode(97 + n++)}`, name, placeId: null, stayMin: 60, fixedMin: null, sticker: 'other', note: '', ...more } }, u)
    return id
  }
  const id = Object.fromEntries(s.members.map((m) => [m.name, m.id])) as Record<'甲' | '乙' | '丙', string>
  return { a, b, tripId, get, s, send, add, id, password }
}
const flight = (from: string, who: string[] = []) => ({ kind: 'flight', stayMin: 180, flight: { no: 'BR198', from, to: '成田', code: '', who } })
const stay = (nights: number) => ({ kind: 'stay', stayMin: 0, stay: { nights, outMin: null, meals: null, paid: null, site: '', booker: null, alt: '' } })

test('開關：讀得到自己這支手機的，全關就刪掉；換訂閱不會留下舊的', async () => {
  const { a, b } = await setup()
  const state = (u: SupabaseClient, e: string) => call(u, 'get_push', { p_endpoint: e })
  const off = { tomorrow: false, soon: false, edits: false, quiet: [22, 7, 22, 7] }
  const first = await on(a, { soon: true })
  expect(await state(a, first)).toEqual({ ...off, soon: true })
  expect(await state(b, first)).toEqual(off)
  const second = await on(a, { edits: true })
  expect(await state(a, first)).toEqual(off)
  expect(await state(a, second)).toEqual({ ...off, edits: true })
  // 同一支手機換了身分，跟著新的身分
  await on(b, { tomorrow: true }, second)
  expect(await state(a, second)).toEqual(off)
  await on(b, {}, second)
  expect(sql(`select count(*) from private.push_subs where user_id in (${quote(await uid(a))}, ${quote(await uid(b))})`)).toBe('0')
})

test('國定假日每年自己更新：補班的星期六算平日；抓到的不完整就留著舊的', async () => {
  const off = (day: string) => sql(`select private.is_day_off('${day}')`) === 't'
  const take = (rows: unknown) => sql(`select private.take_holidays(${quote(JSON.stringify(rows))})`) === 't'
  /** 2031 年的日曆，一天一列 */
  const year = (holidays: string[], work: string[] = []) =>
    Array.from({ length: 365 }, (_, i) => {
      const day = new Date(Date.UTC(2031, 0, 1 + i))
      const date = day.toISOString().slice(0, 10).replaceAll('-', '')
      return { date, week: '一', isHoliday: holidays.includes(date) || (day.getUTCDay() % 6 === 0 && !work.includes(date)), description: '' }
    })
  const days = ['20310101', '20310122', '20310123', '20310124', '20310127', '20310228']
  try {
    expect(off('2031-01-22')).toBe(false)
    expect(take(year(days, ['20310201']))).toBe(true)
    expect(['2031-01-22', '2031-01-04', '2031-02-02'].map(off)).toEqual([true, true, true])
    expect(['2031-02-01', '2031-01-28'].map(off)).toEqual([false, false])
    expect(off('2027-02-10')).toBe(true)
    // 少一天、重複一天、沒有任何國定假日、不是日曆：都不收
    const good = year(days)
    for (const bad of [good.slice(1), [...good.slice(1), good[5]], year([]), [], { message: 'x' }, good.map(({ date }) => ({ date }))]) expect(take(bad)).toBe(false)
    expect(off('2031-02-01')).toBe(false)
    // 改過公告：整年換成新的
    expect(take(year([...days.slice(1), '20310102']))).toBe(true)
    expect(['2031-01-01', '2031-01-02', '2031-02-01'].map(off)).toEqual([false, true, true])
  } finally {
    sql(`delete from private.holidays where date >= '2031-01-01'`)
  }
})

test('只接受真的推播服務；金鑰和待送的只有伺服器拿得到', async () => {
  const { a } = await setup()
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/fcm.googleapis.com/', 'https://a@evil.example/x', `https://fcm.googleapis.com/${'x'.repeat(2000)}`])
    await expect(on(a, { soon: true }, bad), bad).rejects.toThrow('invalid_input')
  for (const good of ['https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) await on(a, { soon: true }, good + randomUUID())
  for (const u of [a, anon()]) for (const [fn, args] of [['take_push', {}], ['drop_push', { p_endpoint: 'x' }], ['push_keys', {}]] as const) await expect(call(u, fn, args), fn).rejects.toThrow('permission denied')
  await expect(call(anon(), 'push_public_key', {})).rejects.toThrow('permission denied')
})

test('明天的行程：前一晚 8 點，出發前一晚用台灣時間，只寫自己的，一晚一則', async () => {
  const { a, b, add, id } = await setup()
  await on(a, { tomorrow: true })
  await on(b, { tomorrow: true })
  await add(0, '長榮 BR198', { ...flight('桃園', [id.甲]), fixedMin: 530 })
  await add(0, '上野公園')
  await add(0, '新宿飯店', stay(1))
  await add(1, '換日幣', { kind: 'memo' })
  await add(2, '只有丙的飛機', { ...flight('成田', [id.丙]), fixedMin: 600 })
  // 台灣晚上 8 點 = 12:00Z；日本晚上 8 點 = 11:00Z
  expect(await tick('2027-02-09T11:55Z', a)).toEqual([])
  const [m] = await tick('2027-02-09T12:00Z', a)
  expect(m).toMatchObject({ title: '明天 08:50 起飛', body: '第 1 天：長榮 BR198、上野公園，入住新宿飯店' })
  expect(m!.url).toMatch(/^\/trip\?id=[0-9a-f-]{36}$/)
  expect(await tick('2027-02-09T12:05Z', a)).toEqual([])
  expect(await texts('2027-02-09T12:05Z', b)).toEqual(['明天 09:00 出發｜第 1 天：上野公園，入住新宿飯店'])
  // 只有備註，或只有別人的飛機：不送
  for (const at of ['2027-02-10T11:00Z', '2027-02-10T12:00Z', '2027-02-11T11:00Z', '2027-02-11T12:00Z', '2027-02-12T11:00Z']) expect(await tick(at, a), at).toEqual([])
})

test('快到時間了：前 30 分鐘；航班前 3 小時，台灣起飛用台灣時間，只給搭的人；改時間會重送', async () => {
  const { a, b, add, send, id } = await setup()
  await on(a, { soon: true })
  await on(b, { soon: true })
  await add(0, '集合', { fixedMin: 360 })
  await add(0, '去程', { ...flight('台北桃園', [id.甲]), fixedMin: 600 })
  const lunch = await add(0, '壽司', { fixedMin: 900 })
  await add(0, '飯店', { ...stay(1), fixedMin: 900 })
  const back = await add(2, '回程', { ...flight('成田'), fixedMin: 900 })
  // 06:00 集合在台灣：21:30Z 提醒。起飛 10:00 台灣 = 02:00Z，3 小時前 = 23:00Z
  expect(await tick('2027-02-09T21:25Z', a)).toEqual([])
  expect(await texts('2027-02-09T21:30Z', a)).toEqual(['06:00 集合｜快到時間了'])
  expect(await tick('2027-02-09T22:55Z', a)).toEqual([])
  expect(await texts('2027-02-09T23:00Z', a)).toEqual(['10:00 起飛：去程｜BR198 台北桃園到成田'])
  expect(await tick('2027-02-09T23:05Z', b)).toEqual([])
  // 15:00 日本 = 06:00Z
  expect(await tick('2027-02-10T05:25Z', a)).toEqual([])
  expect(await texts('2027-02-10T05:30Z', a)).toEqual(['15:00 壽司｜快到時間了'])
  await send({ t: 'stop.update', id: lunch, patch: { fixedMin: 960 } })
  expect(await texts('2027-02-10T06:30Z', a)).toEqual(['16:00 壽司｜快到時間了'])
  expect(await tick('2027-02-10T06:35Z', a)).toEqual([])
  await send({ t: 'stop.update', id: back, patch: { stamped: true } })
  expect(await tick('2027-02-12T03:05Z', a)).toEqual([])
})

describe('家人改了行程', () => {
  const at = (s: { tripId: string }, time: string) => sql(`update public.changes set at = ${quote(time)} where trip_id = ${quote(s.tripId)}`)
  const start = async () => {
    const s = await setup('Asia/Taipei')
    await on(s.a, { edits: true })
    sql(`update private.push_subs set edits_at = '2027-01-01T00:00Z' where user_id = ${quote(await uid(s.a))}`)
    return s
  }

  test('等 10 分鐘合成一則，自己改的不送，送過不再送', async () => {
    const s = await start()
    await s.add(0, '自己加的')
    at(s, '2027-01-05T04:00Z')
    expect(await tick('2027-01-05T04:15Z', s.a)).toEqual([])
    const spa = await s.add(1, '泡溫泉', {}, s.b)
    const gone = await s.add(1, '加了又刪', {}, s.b)
    await s.send({ t: 'stop.remove', id: gone }, s.b)
    await s.send({ t: 'stop.move', id: spa, dayId: s.s.days[2]!.id, rank: 'a5' }, s.b)
    await s.send({ t: 'day.update', id: s.s.days[1]!.id, patch: { city: '台南' } }, s.b)
    await s.send({ t: 'pack.add', id: randomUUID(), name: '泳衣' }, s.b)
    at(s, '2027-01-05T05:00Z')
    expect(await tick('2027-01-05T05:05Z', s.a)).toEqual([])
    expect(await texts('2027-01-05T05:10Z', s.a)).toEqual(['乙改了「測試旅程」｜第 3 天加了「泡溫泉」、改了第 2 天'])
    expect(await tick('2027-01-05T05:15Z', s.a)).toEqual([])
  })

  test('晚上 10 點到早上 7 點不吵，早上補送；蓋章和照片不算；太多項只寫前三項', async () => {
    const s = await start()
    const ids = []
    for (const name of ['一', '二', '三', '四', '五']) ids.push(await s.add(0, name))
    at(s, '2027-01-04T00:00Z')
    await s.send({ t: 'stop.update', id: ids[0], patch: { stamped: true } }, s.b)
    at(s, '2027-01-05T14:00Z')
    expect(await tick('2027-01-06T04:00Z', s.a)).toEqual([])
    await s.send({ t: 'stop.remove', id: ids[0] }, s.b)
    for (const x of ids.slice(1)) await s.send({ t: 'stop.update', id: x, patch: { note: '記得' } }, s.b)
    at(s, '2027-01-06T14:05Z') // 台灣 22:05
    expect(await tick('2027-01-06T14:20Z', s.a)).toEqual([])
    expect(await tick('2027-01-06T22:55Z', s.a)).toEqual([])
    expect(await texts('2027-01-06T23:00Z', s.a)).toEqual(['乙改了「測試旅程」｜刪除了「一」、改了第 1 天的「二」、改了第 1 天的「三」，還有 2 項'])
  })

  test('不吵的時間每支手機各自設定，平日假日分開，也可以整晚都通知', async () => {
    const s = await start()
    const late = [23, 6, 1, 10] // 平日 23–6，假日凌晨 1 點–10 點
    const phones: [SupabaseClient, number[]][] = [[await newUser(), late], [await newUser(), []]]
    for (const [u, quiet] of phones) {
      await enter(u, s.password, '甲')
      await on(u, { edits: true, quiet })
    }
    // 舊版的 APP 不會給時間：照原本設的
    await on(phones[0]![0], { edits: true, tomorrow: true })
    sql(`update private.push_subs set edits_at = '2027-01-01T00:00Z' where user_id in (${(await Promise.all(phones.map(([u]) => uid(u)))).map(quote).join()})`)
    const who = await Promise.all([s.a, ...phones.map(([u]) => u)].map(uid))
    /** 台灣時間 time 有人改，隔 15 分鐘誰會收到：沒改過設定的、平日假日不同的、整晚都通知的。時間點很多，合成一次問資料庫才不會太慢 */
    const heard = async (time: string, name: string) => {
      await s.add(0, name, {}, s.b)
      const moment = new Date(`${time}+08:00`)
      const mine = `user_id in (${who.map(quote).join()})`
      const got = sql(`
        update public.changes set at = ${quote(moment.toISOString())} where trip_id = ${quote(s.tripId)};
        do $$ begin perform private.push_tick(${quote(new Date(moment.getTime() + 15 * 60_000).toISOString())}); end $$;
        select coalesce(json_agg(user_id), '[]') from private.push_outbox where ${mine};
        delete from private.push_outbox where ${mine};`)
      return who.map((id) => (JSON.parse(got) as string[]).filter((x) => x === id).length)
    }
    expect(await heard('2027-01-07T22:10', '星期四晚上')).toEqual([0, 1, 1])
    expect(await heard('2027-01-08T06:10', '星期五早上')).toEqual([0, 1, 1])
    expect(await heard('2027-01-08T23:10', '星期五深夜')).toEqual([0, 0, 1])
    expect(await heard('2027-01-09T00:10', '半夜 12 點不會換規則')).toEqual([0, 0, 1])
    expect(await heard('2027-01-09T08:10', '星期六早上')).toEqual([1, 0, 1])
    expect(await heard('2027-01-09T10:10', '星期六睡飽')).toEqual([1, 1, 1])
    expect(await heard('2027-01-10T00:10', '星期六深夜')).toEqual([0, 1, 1])
    expect(await heard('2027-01-10T01:10', '星期日凌晨')).toEqual([0, 0, 1])
    expect(await heard('2027-01-11T00:30', '星期日深夜')).toEqual([0, 1, 1])
    expect(await heard('2027-01-11T01:10', '星期一凌晨')).toEqual([0, 0, 1])
    expect(await heard('2027-01-11T06:10', '星期一早上')).toEqual([0, 1, 1])
    // 國定假日和補假：前一晚照平日開始，早上照假日結束
    expect(await heard('2027-02-28T23:10', '補假前一晚')).toEqual([0, 1, 1])
    expect(await heard('2027-03-01T06:10', '補假早上')).toEqual([0, 0, 1])
    expect(await heard('2027-03-02T00:10', '補假深夜')).toEqual([0, 1, 1])
    expect(await heard('2027-09-15T08:10', '中秋節早上')).toEqual([1, 0, 1])
    expect(await heard('2027-09-16T08:10', '隔天又是平日')).toEqual([1, 1, 1])
    for (const bad of [[22, 7], [12, 7, 22, 7], [22, 13, 22, 7], [22, 7, 24, 7], [22, 7, 22, null]]) await expect(on(s.a, { edits: true, quiet: bad as number[] }), String(bad)).rejects.toThrow('invalid_input')
  })

  test('復原掉的不送；打開開關之前的不送', async () => {
    const s = await start()
    await s.add(0, '改錯了', {}, s.b)
    const change = (await s.get()).changes[0]!
    await call(s.b, 'undo_change', { p_trip: s.tripId, p_change: change.id, p_id: randomUUID(), p_force: false })
    at(s, '2027-01-05T05:00Z')
    expect(await tick('2027-01-05T05:15Z', s.a)).toEqual([])
    await s.add(0, '以前的', {}, s.b)
    await on(s.a, { tomorrow: true })
    await on(s.a, { edits: true })
    expect(await tick(new Date(Date.now() + 86_400_000).toISOString().slice(0, 11) + '04:00Z', s.a)).toEqual([])
  })
})

test('沒去的、被移除的、旅程刪掉的、在別支手機被登出的，都收不到；客人收得到', async () => {
  const { a, b, add, id, tripId } = await setup()
  const guest = await newUser()
  await join(guest, await call(a, 'rotate_invite', { p_trip: tripId }), { name: '客人' })
  for (const u of [a, b, guest]) await on(u, { soon: true })
  for (const [i, name] of ['一', '二', '三', '四'].entries()) await add(1, name, { fixedMin: 600 + i * 60 })
  // 10:00 日本 = 01:00Z
  expect(await texts('2027-02-11T00:30Z', guest)).toEqual(['10:00 一｜快到時間了'])
  expect(await tick('2027-02-11T00:30Z', b)).toHaveLength(1)
  await call(a, 'set_going', { p_trip: tripId, p_member: id.乙, p_going: false })
  const member = (await call<Snapshot>(guest, 'get_trip', { p_trip: tripId })).me
  await call(a, 'remove_member', { p_trip: tripId, p_member: member })
  expect(await tick('2027-02-11T01:30Z', guest)).toEqual([])
  expect(await tick('2027-02-11T01:30Z', b)).toEqual([])
  sql(`update public.family_sessions set seen_at = '2020-01-01' where user_id = ${quote(await uid(a))}`) // 一個月沒打開，還是這支手機
  expect(await tick('2027-02-11T01:30Z', a)).toHaveLength(2)
  sql(`update public.family_sessions set seen_at = '-infinity' where user_id = ${quote(await uid(a))}`)
  expect(await tick('2027-02-11T02:30Z', a)).toEqual([])
  sql(`update public.family_sessions set seen_at = now() where user_id = ${quote(await uid(a))}`)
  await call(a, 'delete_trip', { p_trip: tripId })
  expect(await tick('2027-02-11T03:30Z', a)).toEqual([])
})

test('Function 用的：金鑰只產生一次；取出後就不在了；取消的手機刪掉', async () => {
  const { a } = await setup()
  const endpoint = await on(a, { soon: true })
  const keys = (x: string) => sql(`begin; delete from private.push_keys; select public.push_keys(${x}); select public.push_keys('{"public":"別的","private":{}}') ->> 'public'; rollback;`)
  expect(keys('null')).toBe('別的')
  expect(keys(`'{"public":"P","private":{"d":"x"}}'`).split('\n').at(-1)).toBe('P')
  const user = quote(await uid(a))
  sql(`insert into private.push_outbox (user_id, ttl, message) values (${user}, 60, '{"title":"x"}')`)
  // 一次最多拿 50 筆，跟 Function 一樣拿到沒有為止；別的測試留下的可能排在前面
  const items: { endpoint: string; ttl: number; message: { title: string } }[] = []
  for (let more; (more = JSON.parse(sql('select public.take_push()'))).length > 0; ) items.push(...more)
  expect(items.find((i) => i.endpoint === endpoint)).toMatchObject({ ttl: 60, message: { title: 'x' }, auth: 'A'.repeat(22) })
  expect(sql(`select count(*) from private.push_outbox where user_id = ${user}`)).toBe('0')
  sql(`select public.drop_push(${quote(endpoint)})`)
  expect(sql(`select count(*) from private.push_subs where user_id = ${user}`)).toBe('0')
})
