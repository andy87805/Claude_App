import { added, applyChange, single, undo, type Change } from '@/lib/changes'
import { gridWeeks, weekOrder, weekStart } from '@/lib/dates'
import { clashes, expand, moveTo, suggest, titleOn, type CalEvent, type Draft } from '@/lib/events'
import { toFeed, toIcs } from '@/lib/ics'
import { noteLinks } from '@/lib/links'
import { categoryOf, DEFAULT, readPrefs, type Category } from '@/lib/prefs'
import { lengthLabel } from '@/lib/events'
import { parseSpeech } from '@/lib/speech'
import { plist, workflow } from '../../scripts/shortcut.mjs'

const draft = (o: Partial<Draft> = {}): Draft => ({
  title: '測試', start_date: '2027-01-04', end_date: '2027-01-04', start_time: null, end_time: null,
  category: 'other', note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: null, mark: null, since: null, ...o,
})
const ev = (o: Partial<CalEvent> = {}): CalEvent => ({ ...draft(), id: 'a', skips: [], ...o })

describe('一週從週一開始', () => {
  test('每週的第一天和月曆的第一格', () => {
    expect(weekStart('2027-01-03', 1)).toBe('2026-12-28') // 週日算在前一週
    expect(weekStart('2027-01-04', 1)).toBe('2027-01-04')
    expect(weekStart('2027-01-04')).toBe('2027-01-03')
    expect(gridWeeks('2027-02-10', 1)).toEqual(['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'])
    expect(weekOrder(1)).toEqual([1, 2, 3, 4, 5, 6, 0])
  })
})

describe('生日和紀念日', () => {
  const mom = ev({ title: '媽媽生日', repeat: 'year', mark: 'age', since: 1967 })
  test('每年的數字不一樣', () => {
    expect(expand([mom], '2027-01-01', '2028-12-31').map((o) => o.title)).toEqual(['媽媽生日 滿 60 歲', '媽媽生日 滿 61 歲'])
    expect(titleOn({ ...mom, title: '結婚紀念日', mark: 'years', since: 2022 }, '2027-05-20')).toBe('結婚紀念日 5 週年')
  })
  test('出生那年和更早不寫', () => expect(titleOn({ ...mom, since: 2027 }, '2027-01-04')).toBe('媽媽生日'))
})

describe('搬到別天', () => {
  test('跨日行程長度不變', () => {
    const trip = ev({ start_date: '2027-01-04', end_date: '2027-01-06' })
    expect(moveTo(expand([trip], '2027-01-04', '2027-01-04')[0], '2027-01-10')).toMatchObject({ start_date: '2027-01-10', end_date: '2027-01-12' })
  })
  test('每週重複的，星期幾跟著換', () => {
    const e = ev({ repeat: 'week', repeat_days: [1, 3] })
    expect(moveTo(expand([e], '2027-01-06', '2027-01-06')[0], '2027-01-07').repeat_days).toEqual([1, 4])
  })
})

describe('時間重疊', () => {
  const meeting = ev({ id: 'm', title: '會議', start_time: '14:00', end_time: '15:00' })
  const hit = (o: Partial<Draft>, events = [meeting], id?: string) => clashes(events, draft(o), id).map((o) => `${o.title} ${o.start}`)
  test('有重疊才算，剛好接著不算', () => {
    expect(hit({ start_time: '14:30', end_time: '16:00' })).toEqual(['會議 2027-01-04'])
    expect(hit({ start_time: '15:00', end_time: '16:00' })).toEqual([])
    expect(hit({ start_time: '13:00', end_time: '14:00' })).toEqual([])
    expect(hit({ start_time: '13:30' })).toEqual(['會議 2027-01-04']) // 沒寫結束，當作一小時
  })
  test('全天的、自己、別天的都不算', () => {
    expect(hit({})).toEqual([])
    expect(hit({ start_time: '14:00' }, [ev({ title: '特休' })])).toEqual([])
    expect(hit({ start_time: '14:00' }, [meeting], 'm')).toEqual([])
    expect(hit({ start_time: '14:00', start_date: '2027-01-05', end_date: '2027-01-05' })).toEqual([])
  })
  test('重複的行程，之後撞到也會說', () => {
    expect(hit({ start_time: '14:00', repeat: 'week' }, [ev({ ...meeting, start_date: '2027-02-01', end_date: '2027-02-01' })])).toEqual(['會議 2027-02-01'])
  })
  test('跨過半夜的行程，隔天凌晨也算', () => {
    const night = ev({ id: 'n', title: '夜班', end_date: '2027-01-05', start_time: '23:00', end_time: '03:00' })
    expect(hit({ start_date: '2027-01-05', end_date: '2027-01-05', start_time: '02:00', end_time: '04:00' }, [night])).toEqual(['夜班 2027-01-04'])
  })
})

describe('名稱自動帶出', () => {
  const old = [ev({ id: '1', title: '看牙醫', start_date: '2026-01-01', start_time: '09:00' }), ev({ id: '2', title: '看牙醫', start_date: '2026-12-01', start_time: '15:00' }), ev({ id: '3', title: '牙醫回診' }), ev({ id: '4', title: '晚餐' })]
  test('同名只留最近的，開頭符合的在前', () => {
    expect(suggest(old, '牙醫').map((e) => e.id)).toEqual(['3', '2'])
    expect(suggest(old, ' ')).toEqual([])
  })
})

describe('備註裡的連結', () => {
  const hrefs = (s: string) => noteLinks(s).map((l) => l.href)
  test('網址後面的標點和中文不算進去', () => {
    expect(hrefs('會議：https://zoom.us/j/123?pwd=a，密碼 9')).toEqual(['https://zoom.us/j/123?pwd=a'])
    expect(hrefs('看 www.example.com/a. 還有(https://a.tw/b)')).toEqual(['https://www.example.com/a', 'https://a.tw/b'])
  })
  test('手機、市話、分機、免付費', () => {
    expect(hrefs('0912-345-678、(02)2345-6789、02-2345-6789 分機 12、0800-123-456、+886 912 345 678')).toEqual(['tel:0912345678', 'tel:0223456789', 'tel:0223456789,12', 'tel:0800123456', 'tel:+886912345678'])
  })
  test('帳號、日期、金額不是電話；網址裡的數字也不是', () => {
    expect(hrefs('帳號 0123456789012，2027-01-02，NT$12000，訂單 20270102-0912345678')).toEqual([])
    expect(hrefs('https://a.tw/0912345678')).toEqual(['https://a.tw/0912345678'])
  })
  test('危險的網址不會變成連結', () => expect(hrefs('javascript:alert(1) file:///etc')).toEqual([]))
})

describe('共用設定', () => {
  test('壞掉的內容用預設', () => {
    expect(readPrefs(null)).toEqual(DEFAULT)
    expect(readPrefs({ categories: [], remind: 'x', theme: 'constructor' })).toEqual(DEFAULT)
    expect(readPrefs({ categories: [{ id: 'A!', name: 'x', color: 'red' }, { id: 'kid', name: ' 孩子 ', color: '??' }, { id: 'kid', name: '重複', color: 'red' }], remind: null, monday: true }))
      .toEqual({ ...DEFAULT, categories: [{ id: 'kid', name: '孩子', color: 'gray' }], remind: null, monday: true })
  })
  test('分類不見了就當作「其他」', () => {
    expect(categoryOf(DEFAULT.categories, '沒有').id).toBe('other')
    expect(categoryOf(DEFAULT.categories.slice(0, 2), 'sport').id).toBe('life')
  })
  test('說話新增時照設定的分類和提醒', () => {
    const categories: Category[] = [...DEFAULT.categories.slice(1), { id: 'kid', name: '孩子', color: 'pink' }]
    const say = (s: string) => parseSpeech(s, { date: '2027-01-04', time: '08:00' }, undefined, { ...DEFAULT, categories, remind: 60, remind_all_day: 240 })
    expect(say('明天下午三點孩子才藝課')).toMatchObject({ category: 'kid', remind: 60 })
    expect(say('明天開會')).toMatchObject({ category: 'other', remind: 240 }) // 沒有「工作」這一類了
    expect(say('明天跑步')).toMatchObject({ category: 'sport' })
  })
})

describe('變更和復原', () => {
  const week = ev({ repeat: 'week' })
  const all = [week, ev({ id: 'b', title: '別的' })]
  const other = ev({ id: 'n', title: '改這次', start_date: '2027-01-12', end_date: '2027-01-12' })
  const changes: [string, Change][] = [
    ['新增', { kind: 'add', event: other }], ['修改', { kind: 'edit', event: { ...week, title: '改名' } }], ['只改一次', { kind: 'once', id: 'a', date: '2027-01-11', event: other }],
    ['刪除', { kind: 'remove', id: 'a' }], ['只刪一次', { kind: 'remove', id: 'a', date: '2027-01-11' }],
  ]
  const sorted = (l: CalEvent[]) => l.toSorted((x, y) => (x.id < y.id ? -1 : 1))
  test.each(changes)('%s：重做一次結果一樣，復原後回到原本', (_, c) => {
    const once = applyChange(all, c)
    expect(once).not.toEqual(all)
    expect(sorted(applyChange(once, c))).toEqual(sorted(once))
    expect(sorted(undo(all, c).reduce(applyChange, once))).toEqual(all)
  })
  test('只改一次的那筆不重複', () => expect(single(draft({ repeat: 'year', mark: 'age', since: 1990 }))).toEqual(draft()))
  test('新行程每次的 id 都不同', () => expect(added(draft()).id).not.toBe(added(draft()).id))
})

describe('內建行事曆訂閱', () => {
  const out = toFeed([ev({ title: '媽媽生日', repeat: 'year', mark: 'age', since: 1967, note: '私人備註' }), ev({ id: 'b', note: '私人備註', remind: 30, repeat: 'week' })], '2027-01-04')
  test('歲數每年各一筆，重複的照樣重複', () => {
    expect(out.slice(0, 2).map((e) => e.title)).toEqual(['媽媽生日 滿 60 歲', '媽媽生日 滿 61 歲'])
    expect(new Set(out.map((e) => e.id)).size).toBe(out.length)
    expect(out.at(-1)).toMatchObject({ id: 'b', repeat: 'week' })
  })
  test('不含備註，也不重複提醒', () => expect(toIcs(out, new Date(), DEFAULT.categories)).not.toMatch(/私人|VALARM/))
})

describe('多久', () => {
  const on = (start_time: string | null, end_time: string | null, end_date = '2027-01-04') => lengthLabel({ start_date: '2027-01-04', end_date, start_time, end_time })
  test.each([
    [on('15:00', '15:25'), '25 分'], [on('15:00', '16:30'), '1.5 小時'], [on('15:00', '16:25'), '1 小時 25 分'], [on('23:00', '01:00', '2027-01-05'), '2 小時'],
    [on('09:30', '10:30', '2027-01-07'), '3 天 1 小時'], [on('15:00', null), ''], [on('15:00', '15:00'), ''], [on(null, null), '1 天'], [on(null, null, '2027-01-06'), '3 天'],
  ])('%s', (got, want) => expect(got).toBe(want))
})

test('捷徑樣板會交給別人簽署，裡面只能是空白的；網址問的是第一個動作', () => {
  expect(plist.match(/https?:\/\/[^"<]+/g)).toEqual(['http://www.apple.com/DTDs/PropertyList-1.0.dtd'])
  expect(plist).not.toMatch(/[0-9a-f]{32}/)
  const [ask] = workflow.WFWorkflowImportQuestions
  expect(workflow.WFWorkflowActions[ask.ActionIndex].WFWorkflowActionParameters).toMatchObject({ [ask.ParameterKey]: '' })
})
