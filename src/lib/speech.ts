import { addDays, addMonths, diffDays, firstOn, makeDate, weekday, WEEKDAYS, type Moment } from '@/lib/dates'
import { repeatLabel, type Draft, type Repeat } from '@/lib/events'
import { DEFAULT, type Category, type Prefs } from '@/lib/prefs'
import { calledOut, sort } from '@/lib/topics'

const N = '(\\d{1,2}|[零〇一二兩三四五六七八九十]{1,3})'
const WEEK = '(?:週|周|禮拜|星期)'
const PERIOD = '(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|半夜)'
const DIGITS = '零一二三四五六七八九十'

function num(s: string): number {
  if (/^\d+$/.test(s)) return Number(s)
  const t = s.replace('〇', '零').replace('兩', '二')
  const ten = t.indexOf('十')
  if (ten < 0) return [...t].reduce((n, c) => n * 10 + DIGITS.indexOf(c), 0)
  return (ten ? DIGITS.indexOf(t[ten - 1]) : 1) * 10 + (ten < t.length - 1 ? DIGITS.indexOf(t[ten + 1]) : 0)
}

const weekdayOf = (c: string) => (c === '天' ? 0 : WEEKDAYS.indexOf(c))
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

type Found<T> = { value: T; at: number; end: number }

/** 找出句子裡的日期。base 是「今天」，或範圍的第一天 */
function findDate(text: string, base: string, sticky = false): Found<string> | null {
  const rules: [string, (m: RegExpExecArray) => string | null][] = [
    ['大後天', () => addDays(base, 3)],
    ['後天', () => addDays(base, 2)],
    ['明[天日]', () => addDays(base, 1)],
    ['今[天日]', () => base],
    [`${N}天[之以]?後`, (m) => addDays(base, num(m[1]))],
    [`${N}個?${WEEK}[之以]?後`, (m) => addDays(base, num(m[1]) * 7)],
    // 說話時一週從週一算起：週日說「下週一」是指明天
    [`(下下|下|這|本)?個?${WEEK}([一二三四五六日天])`, (m) => {
      const day = weekdayOf(m[2])
      if (!m[1]) return addDays(base, (day - weekday(base) + 7) % 7)
      const monday = addDays(base, -((weekday(base) + 6) % 7))
      return addDays(monday, ((day + 6) % 7) + 7 * (m[1] === '下下' ? 2 : m[1] === '下' ? 1 : 0))
    }],
    [`(下)?(?:這|本)?個?週末`, (m) => addDays(base, ((6 - weekday(base) + 7) % 7) + (m[1] ? 7 : 0))],
    [`下個?${WEEK}(?!會)`, () => addDays(base, 7 - ((weekday(base) + 6) % 7))],
    ['(?<!\\d)(\\d{1,2})/(\\d{1,2})(?!\\d)', (m) => findDate(`${m[1]}月${m[2]}日`, base)?.value ?? null],
    [`(?:(今|明|後)年|(\\d{4})年)?${N}月${N}[號日]?`, (m) => {
      const year = Number(base.slice(0, 4)) + (m[1] ? '今明後'.indexOf(m[1]) : 0)
      if (m[2] || m[1]) return makeDate(m[2] ? Number(m[2]) : year, num(m[3]), num(m[4]))
      // 沒說年份：今年的已經過了就算明年；2/29 找最近的閏年
      for (let y = year; y < year + 9; y++) {
        const d = makeDate(y, num(m[3]), num(m[4]))
        if (d && d >= base) return d
        if (!d && num(m[4]) !== 29) return null
      }
      return null
    }],
    [`(?<![\\d月零一二三四五六七八九十])(下個?月|這個?月)?${N}[號日](?![遊線店館門出])`, (m) => {
      const first = addMonths(base, m[1]?.startsWith('下') ? 1 : 0)
      const day = num(m[2])
      const on = (month: string) => makeDate(Number(month.slice(0, 4)), Number(month.slice(5, 7)), day)
      const d = on(first)
      return m[1] || (d && d >= base) ? d : (on(addMonths(first, 1)) ?? on(addMonths(first, 2)))
    }],
  ]
  for (const [pattern, read] of rules) {
    const m = new RegExp(pattern, sticky ? 'y' : 'g').exec(text)
    const value = m && read(m)
    if (m && value) return { value, at: m.index, end: m.index + m[0].length }
  }
  return null
}

type Clock = { minutes: number; period: string | null; sure: boolean }

/** 找出句子裡的幾點。after 是日期結束的位置，用來分辨「一點」是時間還是「多喝一點水」 */
function findTime(text: string, after: number, sticky = false): Found<Clock> | null {
  const re = new RegExp(`${PERIOD}?(?:(\\d{1,2})[:：](\\d{2})|${N}點(?:鐘|整|(半)|([一三])刻|${N}分?(?![個人元]))?)`, sticky ? 'y' : 'g')
  for (let m = re.exec(text); m; m = sticky ? null : re.exec(text)) {
    const [all, period = null, h, mm, hour, half, quarter, min] = m
    if (hour === '一' && all === '一點' && m.index !== 0 && m.index !== after) continue
    const hh = num(h ?? hour)
    const minute = mm ? Number(mm) : half ? 30 : quarter ? num(quarter) * 15 : min ? num(min) : 0
    if (hh > 24 || minute > 59) continue
    return { value: { ...toClock(hh, period), minutes: toClock(hh, period).minutes + minute }, at: m.index, end: m.index + all.length }
  }
  if (sticky) return null
  const noon = text.indexOf('中午')
  return noon < 0 ? null : { value: { minutes: 720, period: '中午', sure: true }, at: noon, end: noon + 2 }
}

/** 幾點換成當天第幾分鐘。晚上十二點、晚上一點是隔天，所以會超過 1440 */
function toClock(h: number, period: string | null): Clock {
  let hour = h
  if (period === '下午' || period === '傍晚') hour = h < 12 ? h + 12 : h
  if (period === '晚上') hour = h === 12 ? 24 : h < 5 ? h + 24 : h < 12 ? h + 12 : h
  if (period === '中午') hour = h < 5 ? h + 12 : h
  if (period === '凌晨' || period === '半夜') hour = h % 12
  if (!period && h >= 1 && h <= 6) hour = h + 12 // 只說「三點」通常是下午
  return { minutes: hour * 60, period, sure: !!period || h > 12 }
}

const WEEKLY = new RegExp(`(每個?|每[兩二2]個?|隔個?)${WEEK}的?${WEEK}?([一二三四五六日天](?:[、,和跟]?[一二三四五六日天])*)`)
/** 「每週一三五」「隔週三」。後面的數字可能是別的意思：「每週一三點」是三點，「每週五一起」是一起 */
function findWeekly(text: string): (Found<number[]> & { every: number }) | null {
  const m = WEEKLY.exec(text)
  if (!m) return null
  const from = m.index + m[0].length - m[2].length
  const days = [weekdayOf(m[2][0])]
  let end = from + 1
  for (let i = end; i < from + m[2].length; i++) {
    const split = !'一二三四五六日天'.includes(text[i])
    if (split) i++
    const day = weekdayOf(text[i])
    const after = text.slice(i + 1)
    if (/^[點月號個:]/.test(after) || (text[i] === '日' && /^[文本語常出記式光落期]/.test(after)) || (!split && (day || 7) <= (days.at(-1)! || 7))) break
    days.push(day)
    end = i + 1
  }
  return { value: [...new Set(days)].sort(), at: m.index, end, every: /^每個?$/.test(m[1]) ? 1 : 2 }
}

const CATEGORY = '([^，,。、!！?？\\s「」]{1,8}?)'
const SAID = [
  new RegExp(`[，,。、]?(?:幫我)?(?:放|歸|分|加|記)(?:到|在|進|入|成)「?${CATEGORY}」?的?(?:這個)?(?:分類|類別|那一類)(?:裡面?)?[。!！]?$`),
  new RegExp(`^(?:幫我)?(?:放|歸|分|加|記)(?:到|在|進|入|成)「?${CATEGORY}」?的?(?:這個)?(?:分類|類別)(?:裡面?)?[，,。、]?`),
  new RegExp(`[，,。、]?(?:分類|類別|歸類)(?:是|為|用|選|叫|在|設[定成為]|[放歸加分設改]?[到成]|設)「?${CATEGORY}」?[。!！]?$`),
]
/** 句子裡直接說了分類：「放到寵物分類」「分類是寵物」。「分類寵物」「放到寵物」跟名稱很像，所以那一類已經有了才算 */
function findCategory(text: string, list: Category[]): { name: string; rest: string } | null {
  for (const re of SAID) {
    const m = re.exec(text)
    if (m) return { name: m[1], rest: text.replace(m[0], '') }
  }
  const m = /[，,。、]?(?:分類|類別)([^，,。、\s]{1,8})[。]?$/.exec(text)
    ?? /[，,。、]?(?:幫我)?[放歸加](?:到|在|進)([^，,。、\s]{1,8})[。]?$/.exec(text)
  return m && list.some((c) => c.name === m[1]) ? { name: m[1], rest: text.slice(0, m.index) } : null
}

const LEADS = /^(?:[，,。、\s]+|嗯+|呃+|欸+|那個|就是|把(?!拔)|請|麻煩|幫我|我(?:們)?(?:要|想要?|得|需要|必須)|記得|提醒我?|(?:新增|加入|建立|安排)(?:一?個)?|加一?個|(?:行程|事件)[:：]?|要(?!求)|的|開始|去(?=看|吃|買|剪|繳|拿|領|接)|有(?:一?[個場]))/

function cleanTitle(raw: string): string {
  let t = raw
  for (let before = ''; before !== t; ) {
    before = t
    t = t.replace(LEADS, '')
  }
  t = t.replace(/[，,。、]?(?:(?:記得|再)?提醒我(?:一下)?|就這樣|麻煩了|謝謝你?)[，,。、！!]*$/, '')
  // 「明天有部門週會」的「有」不要；「有氧課」「有事」要留
  return t.replace(/^有(?![氧機線關空事])(?=.{2})/, '').replace(/[，,。、！!？?\s]+$/, '')
}

/** 把一句話變成行程。沒說日期就用 day（沒給就是今天）。聽不出名稱時回傳 null */
export const parseSpeech = (input: string, now: Moment, day = now.date, prefs: Prefs = DEFAULT): Draft | null => hear(input, now, day, prefs)?.event ?? null

/** 多一個 fresh，是沒有適合的分類時建議新建的那一類。這時 event 先放在「其他」。unsure 是看不出分類 */
type Heard = { event: Draft; fresh: Category | null; unsure: boolean }
export function hear(input: string, now: Moment, day = now.date, prefs: Prefs = DEFAULT, canCreate = false): Heard | null {
  let text = input.normalize('NFKC').trim()
    .replace(/(?<=[\u4e00-\u9fff])\s+|\s+(?=[\u4e00-\u9fff])/g, '')
    .replace(/今晚/g, '今天晚上').replace(/明晚/g, '明天晚上').replace(/今早/g, '今天早上').replace(/明早/g, '明天早上')
  const said = findCategory(text, prefs.categories)
  // 在網頁打字時不會自動建分類，所以沒有那一類就留在名稱裡
  const picked = said && (canCreate || prefs.categories.some((c) => c.name === said.name)) ? calledOut(said.name, prefs.categories) : null
  if (said && picked) text = said.rest
  let repeat: Repeat | null = null
  text = text.replace(/每天|每日(?!計)/, () => ((repeat = 'day'), ''))
    .replace(new RegExp(`每個?月(?=${N}[號日])`), () => ((repeat = 'month'), ''))
    .replace(new RegExp(`每年(?=${N}月)`), () => ((repeat = 'year'), ''))
  const weekly = repeat ? null : findWeekly(text)
  if (weekly) {
    repeat = 'week'
    text = text.slice(0, weekly.at) + text.slice(weekly.end)
  }

  const draft = (title: string, start: string, from: number | null, end = start, to: number | null = null): Heard | null => {
    const name = cleanTitle(title)
    if (!name) return null
    const shift = (d: string, m: number | null) => (m === null ? d : addDays(d, Math.floor(m / 1440)))
    const { category, fresh, unsure } = picked ? { ...picked, unsure: false } : sort(name, prefs.categories, canCreate)
    return { fresh, unsure, event: {
      title: name, start_date: shift(start, from), end_date: shift(end, to ?? from),
      start_time: from === null ? null : hhmm(from % 1440), end_time: to === null ? null : hhmm(to % 1440),
      category, note: '',
      repeat, repeat_every: weekly?.every ?? 1, repeat_days: weekly?.value ?? null, repeat_until: null, remind: from === null ? prefs.remind_all_day : prefs.remind, mark: null, since: null,
    } }
  }

  const later = new RegExp(`(?:(半)個?小時|${N}個?(半)?(小時|鐘頭|分鐘)(半)?)[之以]?後`).exec(text)
  if (later) {
    const [all, halfHour, n, half, unit, halfAfter] = later
    const wait = halfHour ? 30 : unit === '分鐘' ? num(n) : num(n) * 60 + (half || halfAfter ? 30 : 0)
    return draft(text.replace(all, ''), now.date, minutes(now.time) + wait)
  }

  let start = day
  let end: string | null = null
  const date = weekly ? { value: firstOn(now.date, weekly.value), at: weekly.at, end: weekly.at } : findDate(text, now.date)
  let gap = -1
  if (date) {
    start = date.value
    let stop = date.end
    const to = /^[到至~\-–]/.test(text.slice(stop)) ? findDate(text.slice(stop + 1), start, true) : null
    if (to && to.value >= start && diffDays(start, to.value) < 367) {
      end = to.value
      stop += 1 + to.end
    }
    text = text.slice(0, date.at) + text.slice(stop)
    gap = date.at
  }

  const time = findTime(text, gap)
  if (!time) return draft(text, start, null, end ?? start)
  let from = time.value.minutes
  let stop = time.end
  let to: number | null = null
  const until = /^[到至~\-–]/.test(text.slice(stop)) ? findTime(text.slice(stop + 1), -1, true) : null
  if (until) {
    to = until.value.minutes
    if (!until.value.period && time.value.period && !until.value.sure) to = (to % 720) + (from >= 720 ? 720 : 0)
    while (to <= from) to += until.value.period || until.value.sure ? 1440 : 720
    stop += 1 + until.end
  }
  text = text.slice(0, time.at) + text.slice(stop)

  // 沒說日期，而且這個時間今天已經過了
  if (!date && start === now.date && from <= minutes(now.time)) {
    const evening = from + 720
    if (!time.value.sure && from < 720 && evening > minutes(now.time)) {
      if (to !== null) to += 720
      from = evening
    } else start = addDays(start, 1)
  } else if (weekly && start === now.date && from <= minutes(now.time)) start = firstOn(addDays(start, 1), weekly.value)
  return draft(text, start, from, end ?? start, to)
}

const sayDay = (d: string, today: string) => {
  const [y, m, day] = d.split('-').map(Number)
  const near = ['今天', '明天', '後天'][diffDays(today, d)] ?? ''
  return `${near}${y === Number(today.slice(0, 4)) ? '' : `${y}年`}${m}月${day}日週${WEEKDAYS[weekday(d)]}`
}
function sayTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const period = h < 5 ? '凌晨' : h < 12 ? '上午' : h < 13 ? '中午' : h < 18 ? '下午' : '晚上'
  return `${period}${h > 12 ? h - 12 : h}點${m ? `${m}分` : ''}`
}

/** 給 Siri 唸的確認句 */
export function describeEvent(e: Draft, today: string): string {
  const sameDay = e.start_date === e.end_date
  const time = e.start_time === null ? '全天' : sayTime(e.start_time) + (e.end_time ? `到${sameDay ? '' : sayDay(e.end_date, today)}${sayTime(e.end_time)}` : '')
  if (e.repeat) {
    return `${repeatLabel(e)}，${time}，${e.title}，從${e.start_date === today ? '今天' : sayDay(e.start_date, today)}開始`
  }
  const days = sayDay(e.start_date, today) + (!sameDay && !e.start_time ? `到${sayDay(e.end_date, today)}` : '')
  return `${days}，${time}，${e.title}`
}
