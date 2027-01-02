// 每週行程 桌面小工具。用 Scriptable 執行。
// 大：一個月。中：一個禮拜。小：接下來的行程。
// 大尺寸的「Parameter」填「週」，會改成顯示一個禮拜和時間。
const SITE = "__SITE__"
const KEY = "__KEY__" // 只能讀行程，不能改。外洩時到網頁的設定重新產生，這把就失效
const OPEN_WITH = "__OPEN__" // app：用捷徑「打開行程」開主畫面的 App。safari：用 Safari 開

const FAMILY = config.widgetFamily || "large"
const PARAM = String((typeof args !== "undefined" && args.widgetParameter) || "").trim()

// ---- 日期（都用 "2027-01-06" 這種字串）----
const DAY = 86400000
const two = (n) => String(n).padStart(2, "0")
const ymd = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const ms = (s) => Date.parse(s + "T00:00:00Z")
const add = (s, n) => new Date(ms(s) + n * DAY).toISOString().slice(0, 10)
let FIRST = 0 // 一週從星期幾開始，讀到設定後會改
const weekOf = (s) => add(s, -((weekday(s) - FIRST + 7) % 7))
const gap = (a, b) => Math.round((ms(b) - ms(a)) / DAY)
const weekday = (s) => new Date(ms(s)).getUTCDay()
const NAMES = ["日", "一", "二", "三", "四", "五", "六"]
const now = new Date()
const today = ymd(now)
const clock = `${two(now.getHours())}:${two(now.getMinutes())}`

// ---- 顏色（淺色、深色）----
const color = (light, dark, alpha = 1) => Color.dynamic(new Color(light, alpha), new Color(dark, alpha))
const PAPER = color("#ffffff", "#000000")
const TILE = color("#f2f2ee", "#1c1c1e")
const INK = color("#111111", "#f5f5f5")
const GRAY = color("#6a6a6c", "#98989f")
const FAINT = color("#c2c2c2", "#5a5a5e")
const RED = color("#c8321f", "#ff7a68")
// 分類的顏色照網頁的設定，讀不到才用這些。色塊、直條和字都從同一個顏色調出來，跟網頁一樣
let MARK = { work: ["#c8453a", "#ff8a7d"], life: ["#2f62c8", "#8fb2ff"], sport: ["#23803f", "#7fd99a"], other: ["#a96a00", "#f0be62"] }
let HOLIDAYS = {}
const mix = (a, b, share) => "#" + [1, 3, 5].map((i) => hex2(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share))).join("")
const hex2 = (n) => Math.round(n).toString(16).padStart(2, "0")
const mark = (kind) => MARK[kind] || MARK.other || Object.values(MARK).pop()
const fill = (kind, past) => color(mix(mark(kind)[0], "#ffffff", past ? 0.1 : 0.16), mix(mark(kind)[1], "#000000", past ? 0.1 : 0.25))
const ink = (kind, past) => (past ? GRAY : color(mix(mark(kind)[0], "#111111", 0.5), mix(mark(kind)[1], "#f5f5f5", 0.5)))

// ---- 資料 ----
async function load() {
  const files = FileManager.local()
  const path = files.joinPath(files.documentsDirectory(), "weekly-schedule.json")
  try {
    const req = new Request(`${SITE}/api/widget`)
    req.headers = { Authorization: `Bearer ${KEY}` }
    req.timeoutInterval = 12
    const data = await req.loadJSON()
    if (req.response.statusCode === 401) return { problem: "金鑰失效了，請到行程網頁的設定重新產生程式碼" }
    if (!Array.isArray(data.events)) throw new Error("bad data")
    const saved = { ...data, at: `${now.getMonth() + 1}/${now.getDate()} ${clock}` }
    files.writeString(path, JSON.stringify(saved))
    return saved
  } catch (e) {
    if (!files.fileExists(path)) return { problem: "連不上網路，稍後會再試" }
    const saved = JSON.parse(files.readString(path))
    return { ...saved, stale: saved.at }
  }
}

const isPast = (e) => {
  if (e.end !== today) return e.end < today
  if (!e.time) return false
  const last = e.until || (e.start === e.end ? `${two(Number(e.time.slice(0, 2)) + 1)}${e.time.slice(2)}` : "24:00")
  return last <= clock
}
const on = (events, day) => events.filter((e) => e.start <= day && e.end >= day)

/** 把一週排成橫條：跨日的先排，放不下的算進每天的 more。假日名稱最後排，沒位子就不寫 */
function layout(events, week, max) {
  const used = NAMES.map(() => [])
  const more = NAMES.map(() => 0)
  const rows = Array.from({ length: max }, () => [])
  const list = events
    .map((e) => ({ e, a: Math.max(0, gap(week, e.start)), b: Math.min(6, gap(week, e.end)) }))
    .filter((x) => x.a <= x.b)
  const names = NAMES.map((_, a) => ({ a, b: a, holiday: HOLIDAYS[add(week, a)] })).filter((x) => x.holiday)
  for (const x of [...list.filter((i) => i.b > i.a), ...list.filter((i) => i.b === i.a), ...names]) {
    const cols = []
    for (let c = x.a; c <= x.b; c++) cols.push(c)
    let lane = 0
    while (cols.some((c) => used[c][lane])) lane++
    if (lane >= max) x.holiday || cols.forEach((c) => more[c]++)
    else {
      cols.forEach((c) => (used[c][lane] = true))
      rows[lane].push(x)
    }
  }
  rows.forEach((r) => r.sort((p, q) => p.a - q.a))
  return { rows, more }
}

// ---- 畫圖 ----
/** 各種 iPhone 的小工具大小。認不出來的手機用比較小的，寧可留白也不要被切掉 */
function widgetSize() {
  const s = Device.screenSize()
  const h = Math.max(s.width, s.height)
  const table = [[926, 364, 170, 382], [896, 360, 169, 379], [874, 342, 162, 358], [844, 338, 158, 354], [780, 329, 155, 345], [736, 348, 157, 357], [0, 321, 148, 324]]
  const [, w, medium, large] = h === 912 ? [0, 342, 162, 358] : table.find((t) => h >= t[0])
  return { width: FAMILY === "small" ? medium : w, height: FAMILY === "large" || FAMILY === "extraLarge" ? large : medium }
}

/** 只留放得下的字。中文字寬等於字級，英數大約一半多一點 */
function fit(title, width, size) {
  let used = 0
  let out = ""
  for (const ch of title) {
    used += (ch.codePointAt(0) > 0x2e7f ? 1 : 0.58) * size
    if (used > width + 0.01) break
    out += ch
  }
  return out
}

/** 放得下就寫完整的名稱，放不下就用網站縮短好的，挑放得下的裡面最長的 */
const named = (e, width, size) => [e.title, ...(e.short || [])].find((s) => fit(s, width, size) === s) || fit(e.title, width, size)

/** 讓一格剛好放得下四個中文字的字級 */
const fourWords = (cw) => Math.min(10.5, (cw - 7.5) / 4)

function label(stack, text, size, tint, weight = "regular") {
  const t = stack.addText(text)
  t.font = { regular: Font.regularSystemFont, medium: Font.mediumSystemFont, bold: Font.semiboldSystemFont }[weight](size)
  t.textColor = tint
  t.lineLimit = 1
  t.minimumScaleFactor = 0.85
  return t
}

function box(parent, width, height) {
  const s = parent.addStack()
  s.size = new Size(width, height)
  s.centerAlignContent()
  return s
}
function centered(parent, width, height, text, size, tint, weight) {
  const s = box(parent, width, height)
  s.addSpacer()
  label(s, text, size, tint, weight)
  s.addSpacer()
  return s
}

/** 色塊左邊的直條 */
function strip(parent, e, width, height) {
  const s = box(parent, width, height)
  s.backgroundColor = color(...mark(e.kind), isPast(e) ? 0.45 : 1)
  s.cornerRadius = width / 2
  s.addSpacer()
}

/** 日期數字。今天是實心圓，放不下的寫「+2」 */
function dateCell(parent, day, width, height, size, tint, more) {
  const cell = box(parent, width, height)
  cell.addSpacer()
  const isToday = day === today
  const n = String(Number(day.slice(8)))
  if (isToday) {
    const dot = centered(cell, height, height, n, size, PAPER, "medium")
    dot.backgroundColor = INK
    dot.cornerRadius = height / 2
  } else label(cell, n, size, tint)
  if (more) {
    cell.addSpacer(2)
    label(cell, `+${more}`, size - 2.5, GRAY)
  }
  cell.addSpacer()
}

/** 一排橫條。沒有行程的地方用空白墊著 */
function barRow(parent, row, cw, height, size) {
  const line = parent.addStack()
  let col = 0
  const blank = (n) => n > 0 && box(line, n * cw, height).addSpacer()
  for (const { e, a, b, holiday } of row) {
    blank(a - col)
    const wide = (b - a + 1) * cw
    col = b + 1
    if (holiday) {
      centered(line, wide, height, fit(holiday, wide, size), size, RED)
      continue
    }
    const slot = box(line, wide, height)
    slot.addSpacer()
    const bar = box(slot, wide - 1.5, height)
    bar.backgroundColor = fill(e.kind, isPast(e))
    bar.cornerRadius = 4
    bar.addSpacer(1.5)
    strip(bar, e, 2, height - 6)
    bar.addSpacer(2)
    label(bar, named(e, wide - 7.5, size), size, ink(e.kind, isPast(e)))
    bar.addSpacer()
    slot.addSpacer()
  }
  blank(7 - col)
}

function weekBlock(parent, events, week, o) {
  const { rows, more } = layout(events, week, o.lanes)
  const numbers = parent.addStack()
  for (let i = 0; i < 7; i++) {
    const day = add(week, i)
    dateCell(numbers, day, o.cw, o.numH, o.numF, HOLIDAYS[day] ? RED : o.month && day.slice(0, 7) !== o.month ? FAINT : INK, more[i])
  }
  for (const row of rows) {
    parent.addSpacer(1.5)
    barRow(parent, row, o.cw, o.barH, o.barF)
  }
}

function weekdays(parent, cw, height) {
  const line = parent.addStack()
  for (let i = 0; i < 7; i++) centered(line, cw, height, NAMES[(i + FIRST) % 7], 9.5, GRAY)
}

function drawMonth(w, events, size, stale) {
  const pad = 8
  const cw = (size.width - pad * 2) / 7
  w.setPadding(pad + 1, pad, pad - 2, pad)
  const month = today.slice(0, 7)
  const head = box(w, size.width - pad * 2, 20)
  head.backgroundColor = TILE
  head.cornerRadius = 10
  head.addSpacer()
  label(head, `${now.getFullYear()}年${now.getMonth() + 1}月`, 13.5, INK, "bold")
  if (stale) {
    head.addSpacer(6)
    label(head, `離線，${stale} 的資料`, 9.5, GRAY)
  }
  head.addSpacer()
  weekdays(w, cw, 13)

  const first = `${month}-01`
  const weeks = []
  const next = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1)).toISOString().slice(0, 10)
  for (let s = weekOf(first); s < next; s = add(s, 7)) weeks.push(s)
  const rowH = Math.floor((size.height - pad * 2 - 1 - 33) / weeks.length)
  const numH = 15.5
  const lanes = Math.max(1, Math.floor((rowH - numH) / 15.5))
  const barH = Math.min(17, (rowH - numH - 2) / lanes - 1.5)
  for (const week of weeks) {
    const block = w.addStack()
    block.layoutVertically()
    block.size = new Size(cw * 7, rowH)
    block.topAlignContent()
    weekBlock(block, events, week, { cw, numH, numF: 11, barH, barF: fourWords(cw), lanes, month })
    block.addSpacer()
  }
  w.addSpacer()
}

function drawWeek(w, events, size) {
  const pad = 8
  const cw = (size.width - pad * 2) / 7
  w.setPadding(pad, pad, pad - 2, pad)
  weekdays(w, cw, 13)
  const lanes = Math.floor((size.height - pad * 2 - 13 - 22) / 18.5)
  weekBlock(w, events, weekOf(today), { cw, numH: 22, numF: 14, barH: 17, barF: fourWords(cw), lanes })
  w.addSpacer()
}

/** 大尺寸的一個禮拜：一天一列，寫得下時間 */
function drawWeekRows(w, events, size) {
  const pad = 11
  const wide = size.width - pad * 2
  const left = 36
  w.setPadding(pad, pad, pad - 4, pad)
  const rowH = Math.floor((size.height - pad * 2 + 4) / 7)
  for (let i = 0; i < 7; i++) {
    const day = add(weekOf(today), i)
    const list = on(events, day)
    const row = w.addStack()
    row.size = new Size(wide, rowH)
    row.topAlignContent()
    const date = row.addStack()
    date.layoutVertically()
    date.size = new Size(left, rowH)
    centered(date, left - 6, 12, NAMES[weekday(day)], 9.5, GRAY)
    dateCell(date, day, left - 6, 22, 14, HOLIDAYS[day] ? RED : INK, 0)
    date.addSpacer()
    const side = row.addStack()
    side.layoutVertically()
    side.size = new Size(wide - left, rowH)
    const perLine = list.length > 2 ? 2 : 1
    const shown = list.length > 4 ? 3 : 4
    const bw = (wide - left) / perLine
    if (HOLIDAYS[day] && list.length < 2) {
      const line = box(side, wide - left, 20)
      line.addSpacer(6)
      label(line, HOLIDAYS[day], 11.5, RED)
      line.addSpacer()
    }
    for (let k = 0; k < Math.min(list.length, shown); k += perLine) {
      const line = side.addStack()
      for (const e of list.slice(k, Math.min(k + perLine, shown))) {
        const slot = box(line, bw, 20)
        const bar = box(slot, bw - 2, 19)
        const past = isPast(e)
        bar.backgroundColor = TILE
        bar.cornerRadius = 6
        bar.addSpacer(7)
        const time = box(bar, 31, 19)
        label(time, e.time && e.start === day ? e.time : "全天", 10.5, past ? GRAY : INK, "bold")
        time.addSpacer()
        strip(bar, e, 3, 12)
        bar.addSpacer(5)
        label(bar, named(e, bw - 54, 11.5), 11.5, past ? GRAY : INK, past ? "regular" : "bold")
        bar.addSpacer()
        slot.addSpacer()
      }
      if (list.length > shown && k + perLine >= shown) centered(line, bw, 20, `還有 ${list.length - shown} 個`, 10, GRAY)
      side.addSpacer(1.5)
    }
    side.addSpacer()
  }
  w.addSpacer()
}

function drawNext(w, events, size) {
  w.setPadding(13, 13, 11, 13)
  const wide = size.width - 26
  const holiday = HOLIDAYS[today]
  label(w, `${now.getMonth() + 1}月${now.getDate()}日 週${NAMES[now.getDay()]}${holiday ? ` ${holiday}` : ""}`, 12, holiday ? RED : GRAY, "medium")
  w.addSpacer(5)
  const list = events.filter((e) => !isPast(e)).slice(0, 3)
  if (!list.length) label(w, "接下來沒有行程", 14, INK, "medium")
  for (const e of list) {
    const bar = w.addStack()
    bar.size = new Size(wide, 34)
    bar.centerAlignContent()
    strip(bar, e, 4, 28)
    bar.addSpacer(7)
    const text = bar.addStack()
    text.layoutVertically()
    label(text, named(e, wide - 14, 12.5), 12.5, INK, "bold")
    const day = e.start <= today ? "今天" : e.start === add(today, 1) ? "明天" : `${Number(e.start.slice(5, 7))}/${Number(e.start.slice(8))} 週${NAMES[weekday(e.start)]}`
    label(text, `${day} ${e.time || "全天"}`, 10, GRAY)
    bar.addSpacer()
    w.addSpacer(3)
  }
  w.addSpacer()
}

// ---- 開始 ----
const w = new ListWidget()
w.backgroundColor = PAPER
w.url = OPEN_WITH === "safari" ? SITE : `shortcuts://run-shortcut?name=${encodeURIComponent("打開行程")}`
// 最早什麼時候重畫。實際時間由 iOS 決定；過了半夜一定要換「今天」
const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 1)
w.refreshAfterDate = new Date(Math.min(now.getTime() + 20 * 60000, midnight.getTime()))

const { events, stale, problem, holidays, kinds, monday } = await load()
if (monday) FIRST = 1
if (holidays) HOLIDAYS = holidays
if (kinds) MARK = Object.fromEntries(Object.entries(kinds).map(([id, k]) => [id, k.mark]))
const size = widgetSize()
if (problem) {
  w.setPadding(16, 16, 16, 16)
  const t = label(w, problem, 14, INK, "medium")
  t.lineLimit = 4
} else if (FAMILY === "small") drawNext(w, events, size)
else if (FAMILY === "medium") drawWeek(w, events, size)
else if (PARAM === "週" || PARAM === "周") drawWeekRows(w, events, size)
else drawMonth(w, events, size, stale)

if (config.runsInWidget) Script.setWidget(w)
else await w.presentLarge()
Script.complete()
