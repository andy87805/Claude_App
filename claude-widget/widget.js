// 每週行程：大是一個月、中是一個禮拜、小是接下來的行程。只看不改。
const SITE = "https://example.com/";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const pin = (...kids) => ZStack({ align: "topLeading", ...FULL, frameAlign: "topLeading" }, kids);
const box = (x, y, w, h, ...kids) => ZStack({ align: "topLeading", width: w, height: h, frameAlign: "topLeading", offset: { x, y } }, kids);

// ---- 日期：一天是一個整數（從 start.js 照抄）----
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);
const monthGrid = (year, month, firstWeekday = 0) => { const first = weekOf(dayAt(year, month, 1), firstWeekday)[0], weeks = Math.ceil((dayAt(year, month + 1, 1) - first) / 7); return Array.from({ length: weeks }, (_, w) => daysFrom(first + w * 7, 7).map(day => ({ day, n: partsOf(day).n, inMonth: partsOf(day).month === (month + 11) % 12 + 1 }))); };
const NAMES = ["日", "一", "二", "三", "四", "五", "六"];
const iso = day => new Date(day * DAY).toISOString().slice(0, 10);
const clockOf = ctx => formatOf("en-GB", { timeZone: ctx.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ctx.now));

// ---- 顏色，和網頁一樣 ----
const ground = { light: "#FFFFFF", dark: "#000000" }, ink = { light: "#111111", dark: "#F5F5F5" }, gray = { light: "#6A6A6C", dark: "#98989F" }, PILL = { light: "#F2F2EE", dark: "#1C1C1E" };
const MARK = { work: { light: "#C8453A", dark: "#FF8A7D" }, life: { light: "#2F62C8", dark: "#8FB2FF" }, sport: { light: "#23803F", dark: "#7FD99A" }, other: { light: "#A96A00", dark: "#F0BE62" } };
/** 把兩個顏色照比例混在一起，跟網頁的 color-mix 一樣 */
const mix = (a, b, share) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("");
const blend = (a, b, l, d) => ({ light: mix(a.light, b.light, l), dark: mix(a.dark, b.dark, d) });
const RED = { light: "#C8321F", dark: "#FF7A68" };   // 國定假日
const HEX = /^#[0-9a-f]{6}$/i, pair = (v, other) => (Array.isArray(v) && HEX.test(v[0]) && HEX.test(v[1]) ? { light: v[0], dark: v[1] } : other);
// 分類和顏色照網頁的設定，讀不到就用上面的
const toneOf = (ctx, e) => { const k = ctx.state.kinds && ctx.state.kinds[e.kind]; const mark = pair(k && k.mark, MARK[e.kind] ?? MARK.other); return { mark, fill: blend(mark, ground, 0.16, 0.25), past: blend(mark, ground, 0.1, 0.1), text: blend(mark, ink, 0.5, 0.5) }; };
const firstOf = ctx => (ctx.state.monday ? 1 : 0);
const holidayOn = (ctx, day) => (ctx.state.holidays && ctx.state.holidays[iso(day)]) || "";
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
const root = { containerBackground: { linear: [ground, ground] }, tint: ink, color: ink, lineGap: 3, padding: 4, ...FULL };

// ---- 行程 ----
const EVERY = 30;
const isTime = v => typeof v === "string" && /^\d{2}:\d{2}$/.test(v);
const eventOf = e => {
  const start = dayOf(e && e.start), end = dayOf(e && e.end), time = isTime(e && e.time) ? e.time : null;
  const short = (Array.isArray(e && e.short) ? e.short : []).filter(s => typeof s === "string" && s.trim()).slice(0, 5).map(s => s.slice(0, 24));
  return { title: (typeof (e && e.title) === "string" && e.title.trim() ? e.title.trim() : "沒有名稱").slice(0, 40), start, end: end >= start ? end : start, time, until: time && isTime(e.until) ? e.until : null, kind: typeof (e && e.kind) === "string" ? e.kind.slice(0, 16) : "other", ...(short.length ? { short } : {}) };
};
// 沒寫結束時間的，當作一小時
const lastOf = e => !e.time ? "24:00" : e.until || (e.start === e.end ? String(+e.time.slice(0, 2) + 1).padStart(2, "0") + e.time.slice(2) : "24:00");
const lookAt = ctx => {
  const today = dayOf(ctx.now, ctx.timeZone), clock = clockOf(ctx), all = ctx.state.events;
  const isPast = e => e.end < today || (e.end === today && lastOf(e) <= clock);
  return { today, clock, all, isPast, tone: e => toneOf(ctx, e), next: all.filter(e => !isPast(e)).slice(0, 20), done: all.filter(isPast).slice(-10).reverse() };
};
const sayWhen = (e, { today, clock, isPast }) => {
  if (isPast(e)) return partsOf(e.end).month + "/" + partsOf(e.end).n + " 已結束";
  if (e.start <= today) {
    if (e.time && (e.start < today || e.time <= clock)) return e.until && e.end === today ? "現在，到 " + e.until : "現在";
    return e.time ? "今天 " + e.time : e.end > today ? "今天到 " + partsOf(e.end).month + "/" + partsOf(e.end).n : "今天全天";
  }
  const p = partsOf(e.start), day = e.start === today + 1 ? "明天" : p.month + "/" + p.n + " 週" + NAMES[p.weekday];
  return day + " " + (e.time || (e.end > e.start ? "到 " + partsOf(e.end).month + "/" + partsOf(e.end).n : "全天"));
};

// ---- 月曆格 ----
/** 名稱放得下的部分，和它佔幾行。英文整個字一起換行，比一行還長的字只留放得下的 */
const fitted = (title, width, most = 2, size = 12) => {
  let text = "", used = 0, lines = 1;
  const wide = ch => (ch.codePointAt(0) > 0x2e7f ? size * 1.04 : size * 0.63);
  for (const part of title.match(/[\u2e80-\u{3ffff}]|\s+|[^\s\u2e80-\u{3ffff}]+/gu) ?? []) {
    const all = [...part].reduce((sum, ch) => sum + wide(ch), 0), word = part.codePointAt(0) < 0x2e80;
    if (used && used + all > width) {
      if (!part.trim()) { used = width; continue; }
      if (lines < most) { lines++; used = 0; text = text.trimEnd() + (word || text.endsWith("\u200b") ? "\n" : ""); } else if (!word) break;
    }
    for (const ch of part) { if (used + wide(ch) > width) { used = width; text += "\u200b"; break; } text += ch; used += wide(ch); }
  }
  return { text: text.replaceAll("\u200b", "").trimEnd(), lines };
};
/** 放得下就寫完整的名稱，放不下就用網站縮短好的，挑放得下的裡面最長的 */
const named = (e, width, most, size = 12) => {
  const bare = s => s.replace(/\s/g, "");
  for (const s of [e.title, ...(e.short ?? [])]) { const f = fitted(s, width, most, size); if (bare(f.text) === bare(s)) return f; }
  return fitted(e.short?.length ? e.short[e.short.length - 1] : e.title, width, most, size);
};
/** 排一週：跨日的先排，單日的往下放。有空位就多給幾行寫名稱和時間，放不下的算進 more。假日名稱最後排，沒位子就不寫 */
const plan = (events, first, lanes, width, names) => {
  const busy = daysFrom(0, 7).map(() => Array(lanes).fill(false)), more = Array(7).fill(0), bars = [];
  const holidays = names.map((title, i) => ({ e: { title, time: null, holiday: true }, a: i, b: i })).filter(x => x.e.title);
  const list = [...events.map(e => ({ e, a: Math.max(0, e.start - first), b: Math.min(6, e.end - first) })).filter(x => x.a <= x.b), ...holidays];
  const spares = busy.map((_, c) => lanes - list.filter(x => x.a <= c && x.b >= c).length);   // 每天都排完後還空幾行
  for (const x of list.filter(x => x.b > x.a)) {
    const cols = daysFrom(x.a, x.b - x.a + 1), lane = daysFrom(0, lanes).find(l => cols.every(c => !busy[c][l]));
    if (lane === undefined) { cols.forEach(c => more[c]++); continue; }
    const need = named(x.e, cols.length * (width + 4) - 4, lanes).lines;
    let n = 1;
    while (n < need && lane + n < lanes && cols.every(c => spares[c] > 0 && !busy[c][lane + n])) { cols.forEach(c => spares[c]--); n++; }
    for (let l = 0; l < n; l++) cols.forEach(c => (busy[c][lane + l] = true));
    bars.push({ ...x, lane, rows: n, name: n });
  }
  for (let c = 0; c < 7; c++) {
    const mine = list.filter(x => x.a === c && x.b === c), free = busy[c].filter(b => !b).length, shown = mine.slice(0, free).sort((x, y) => !!y.e.holiday - !!x.e.holiday);
    more[c] += mine.slice(free).filter(x => !x.e.holiday).length;
    let spare = free - shown.length, lane = 0;
    const name = shown.map(x => named(x.e, width, lanes).lines), rows = shown.map(() => 1);
    for (const goal of [i => name[i], i => name[i] + (shown[i].e.time ? 1 : 0)]) shown.forEach((_, i) => { while (spare && rows[i] < goal(i)) { rows[i]++; spare--; } });
    shown.forEach((x, i) => {
      while (busy[c][lane]) lane++;
      let n = 1;
      while (n < rows[i] && lane + n < lanes && !busy[c][lane + n]) n++;
      bars.push({ ...x, lane, rows: n, name: Math.min(n, name[i]) });
      lane += n;
    });
  }
  return { bars, more };
};
const DAYS = 18;   // 「一二三四五六日」那一列
const grid = (ctx, weeks, w, h) => {
  const see = lookAt(ctx), cw = w / 7, rh = (h - DAYS) / weeks.length, top = rh > 70 ? 25 : rh > 51 ? 20.5 : 16, lanes = Math.max(1, Math.floor((rh - top) / 14.99)), lh = Math.min((rh - top) / lanes, 17);
  const strips = new Map();   // 色塊左邊的直條：同一種顏色畫成一條路徑，省記憶體
  const week = (days, i) => {
    const { bars, more } = plan(see.all, days[0].day, lanes, cw - 6.5, days.map(d => holidayOn(ctx, d.day)));
    return box(0, i * rh, w, rh,
      days.map((d, c) => {
        const now = d.day === see.today, size = top > 20 ? 15 : 13;
        const at = { width: cw, height: top - 1, offset: { x: c * cw, y: 0 } };
        if (!now && !more[c]) return t(d.n, size, "regular", { color: holidayOn(ctx, d.day) ? RED : d.inMonth ? ink : gray, ...at });   // 少一層，畫得快一點
        return HStack({ spacing: 2, ...at },
          t(d.n, size, now ? "semibold" : "regular", now ? { color: ground, background: ink, clip: "circle", width: top - 1, height: top - 1 } : { color: holidayOn(ctx, d.day) ? RED : d.inMonth ? ink : gray }),
          more[c] ? t("+" + Math.min(more[c], 9), 12, "regular", { color: gray }) : null);
      }),
      bars.map(({ e, a, b, lane, rows, name = 1 }) => {
        if (e.holiday) return t(fitted(e.title, cw - 2, name).text, 12, "regular", { color: RED, width: cw, height: rows * lh - 1, lineLimit: name, lineGap: 0, offset: { x: a * cw, y: top + lane * lh } });
        const past = see.isPast(e), tone = see.tone(e), color = past ? gray : tone.text, wide = (b - a + 1) * cw - 1, tall = rows * lh - 1, x = a * cw + 0.5, y = top + lane * lh;
        const key = e.kind + past, strip = strips.get(key) ?? { mark: tone.mark, past, d: [] };
        if (strip.d.length < 199) strip.d.push(["M", (x + 2.5) / w, (i * rh + y + 4) / (h - DAYS)], ["L", (x + 2.5) / w, (i * rh + y + tall - 4) / (h - DAYS)]);
        strips.set(key, strip);
        const plate = { width: wide, height: tall, frameAlign: "leading", background: past ? tone.past : tone.fill, cornerRadius: 5, offset: { x, y }, padding: { leading: 5 } };
        const words = o => t(named(e, wide - 5.5, name).text, 12, "regular", { color, privacy: true, lineLimit: name, lineGap: 0, textAlign: "leading", ...o });
        return rows > name ? VStack({ align: "leading", spacing: 0, ...plate }, words(), t(e.time, 11, "regular", { color: past ? gray : { light: tone.text.light + "CC", dark: tone.text.dark + "CC" } })) : words(plate);
      }));
  };
  const sheet = weeks.map(week);
  return [HStack({ spacing: 0, width: w, height: 16 }, weeks[0].map(d => t(NAMES[partsOf(d.day).weekday], 13, "regular", { color: gray, width: cw }))),
    box(0, DAYS, w, h - DAYS, sheet, [...strips.values()].map(({ mark, past, d }) => Path({ d, stroke: mark, lineWidth: 2, lineCap: "round", width: w, height: h - DAYS, opacity: past ? 0.45 : 1 })))];
};
/** 一天一列的禮拜，寫得下時間和整個名稱 */
const agenda = (ctx, days, w, h) => {
  const see = lookAt(ctx), rh = h / 7, lines = Math.floor((rh - 2) / 19), side = w - 42;
  return days.map(({ day, n }, i) => {
    const mine = see.all.filter(e => e.start <= day && e.end >= day), across = mine.length > lines ? 2 : 1, slots = lines * across, cut = mine.length > slots ? slots - 1 : slots, bw = side / across;
    const now = day === see.today, holiday = holidayOn(ctx, day), alone = mine.length === 1 && !(holiday && lines < 2), step = across > 1 ? 19 : Math.max(19, Math.min(28, Math.floor((rh - 3) / mine.length)));
    return box(0, i * rh, w, rh,
      VStack({ spacing: 0, width: 36, height: 37 }, t("週" + NAMES[partsOf(day).weekday], 12, "regular", { color: gray, height: 14 }), t(n, 15, now ? "semibold" : "regular", { width: 23, height: 23, color: now ? ground : holiday ? RED : ink, ...(now ? { background: ink, clip: "circle" } : {}) })),
      mine.slice(0, cut).map((e, k) => {
        const past = see.isPast(e), tone = see.tone(e), begins = e.time && e.start === day, tall = alone ? Math.min(rh - 4, holiday ? 37 : 48) - (holiday ? 19 : 0) : step - 1, two = tall > 30, stretch = two && fitted(e.title, bw - 72, 2, 13).lines > 1;
        return HStack({ spacing: 6, width: bw - 2, height: tall, frameAlign: "leading", padding: { horizontal: 8 }, background: PILL, cornerRadius: two ? 12 : 6, offset: { x: 42 + (k % across) * bw, y: 1 + Math.floor(k / across) * step } },
          VStack({ align: "leading", spacing: 0, width: 42, frameAlign: "leading" }, t(begins ? e.time : "全天", 13, "semibold", { color: past ? gray : ink }), two && begins && e.until && e.end === day ? t(e.until, 12, "regular", { color: gray }) : null),
          Capsule({ fill: tone.mark, width: 3, height: two ? tall - 14 : 12, opacity: past ? 0.45 : 1 }),
          t(named(e, bw - 72, stretch ? 2 : 1, 13).text, 13, past ? "regular" : "semibold", { color: past ? gray : ink, privacy: true, lineGap: 0, lineLimit: stretch ? 2 : 1, textAlign: "leading" }));
      }),
      holiday && mine.length < lines ? t(holiday, 13, "regular", { color: RED, height: 18, offset: { x: 50, y: mine.length ? 20 : 9 } }) : null,
      mine.length > cut ? t("還有 " + (mine.length - cut) + " 個", 13, "regular", { color: gray, height: 18, offset: { x: 50 + ((slots - 1) % across) * bw, y: 1 + (lines - 1) * 19 } }) : null);
  });
};

// ---- 各部分 ----
const waits = ctx => ctx.state.tapUntil > ctx.now;
const inWords = ctx => !!ctx.state.byTap && (waits(ctx) || !ctx.state.at);
const reload = (ctx, o = {}) => Button({ action: "refresh" }, inWords(ctx)
  ? t(waits(ctx) ? "再點一次" : "讀取", 13, "semibold", { height: 32, width: 72, background: PILL, clip: "capsule" })
  : Icon("arrow-clockwise", { label: "重新讀取", font: 17, color: gray, width: 32, height: 32, frameAlign: "trailing", ...o }));
const age = (ctx, o = { fixedSize: true }) => (ctx.state.at && (ctx.state.byTap || ctx.now - ctx.state.at > EVERY * 120000) ? Text({ date: ctx.state.at, style: "relative" }, { font: 13, color: gray, lineLimit: 1, ...o }) : null);
const missing = (ctx, some, none) => (ctx.state.at ? (some ? null : none) : ctx.loadError ? "連不上" : ctx.state.byTap ? null : "讀取中");
/** 一列：名稱和時間。名稱長就排兩行 */
const row = (e, see, h, w) => {
  const tall = fitted(e.title, w - 12, 2, 13).lines > 1;
  return Link(SITE, HStack({ spacing: 8, height: h, ...LEFT }, Capsule({ fill: see.tone(e).mark, width: 4, height: tall ? 42 : 32 }),
    VStack({ align: "leading", spacing: tall ? Math.min(4, h - 47) : 4, lineGap: 0, ...LEFT }, t(e.title, 13, "semibold", { privacy: true, lineLimit: tall ? 2 : 1, textAlign: "leading", ...LEFT }), t(sayWhen(e, see), 13, "regular", { color: gray, ...LEFT }))));
};
const nextList = ctx => {
  const see = lookAt(ctx), none = missing(ctx, see.next.length, "接下來沒有行程");
  return none || !see.next.length ? VStack({ spacing: 8, ...FULL }, Icon("calendar", { font: 34, style: "duotone", color: gray, fill: PILL }), t(none || "還沒讀取", 15, "regular", { color: gray }))
    : List({ id: "next", spacing: 0 }, Header({ height: 32 }, t("接下來", 15, "semibold", LEFT)), see.next.map(e => row(e, see, 49, ctx.width - 394)));
};
/** 特大尺寸最下面的「接下來」：一行一個，最近的五個。行程少就矮一點，把位子留給月曆 */
const ROW = 32, rowsOf = ctx => Math.max(2, Math.min(5, lookAt(ctx).next.length));
const line = (e, see, w) => { const tall = fitted(e.title, w - 125, 2, 13).lines > 1; return Link(SITE, HStack({ spacing: 8, height: ROW, ...LEFT }, Capsule({ fill: see.tone(e).mark, width: 4, height: tall ? 28 : 20 }), t(e.title, 13, "semibold", { privacy: true, lineGap: 0, lineLimit: tall ? 2 : 1, textAlign: "leading", ...LEFT }), t(sayWhen(e, see), 13, "regular", { color: gray, fixedSize: true }))); };
const soon = (ctx, w) => {
  const see = lookAt(ctx), none = missing(ctx, see.next.length, "接下來沒有行程");
  return none || !see.next.length ? Link(SITE, HStack({ spacing: 8, ...FULL }, Icon("calendar", { font: 20, color: gray }), t(none || "還沒讀取", 15, "regular", { color: gray })))
    : List({ id: "next", spacing: 0 }, Header({ height: 22 }, t("接下來", 15, "semibold", LEFT)), see.next.slice(0, 5).map(e => line(e, see, w)));
};
// 翻到別的月或週，十分鐘後自己回到現在
const pageOf = ctx => { const { page } = ctx.state; return page && page.family === ctx.family && page.until > ctx.now ? page.n : 0; };
const isWeek = ctx => ctx.family === "medium" || !!ctx.state.week[ctx.family];
const weeksAt = (ctx, n) => { const today = dayOf(ctx.now, ctx.timeZone), p = partsOf(today); return isWeek(ctx) ? [weekOf(today + n * 7, firstOf(ctx)).map(day => ({ day, n: partsOf(day).n, inMonth: true }))] : monthGrid(p.year, p.month + n, firstOf(ctx)); };
// 只翻到讀過的日期
const holds = (ctx, n) => { const weeks = weeksAt(ctx, n); return !n || (ctx.state.at > 0 && weeks[0][0].day >= ctx.state.from && weeks.pop()[6].day <= ctx.state.to); };
const flip = (by, can) => { const icon = Icon(by < 0 ? "caret-left" : "caret-right", { label: by < 0 ? "往前翻" : "往後翻", font: 17, weight: "semibold", color: gray, width: 32, height: 32, hidden: !can }); return can ? Button({ action: "turn", args: { by } }, icon) : icon; };
const small = ctx => {
  const see = lookAt(ctx), p = partsOf(see.today), { byTap } = ctx.state, none = missing(ctx, see.next.length, "接下來沒有行程");
  const date = p.month + "月" + p.n + "日", holiday = holidayOn(ctx, see.today);
  const body = none || !see.next.length ? Link(SITE, VStack({ align: "leading", spacing: 4, ...FULL, frameAlign: byTap ? "topLeading" : "bottomLeading" }, byTap ? null : VStack({ align: "leading", spacing: 2 }, t("週" + NAMES[p.weekday] + (holiday ? " " + holiday : ""), 15, "regular", { color: holiday ? RED : gray }), t(date, 28, "bold", { accentable: true })), Spacer({ minLength: 0 }), t(none || "還沒讀取", 15, "regular", { color: gray })))
    : List({ id: "next", spacing: 0 }, byTap ? null : Header({ height: 26 }, t(date, 15, "semibold", { ...(holiday ? { color: RED } : {}), minScale: 0.8, ...LEFT })), [...see.next, ...see.done].map(e => row(e, see, byTap ? 47 : 48, ctx.width - 40)));
  return VStack({ ...root, align: "leading", spacing: 4 }, byTap ? HStack({ height: 32, ...LEFT }, reload(ctx, { frameAlign: "leading" }), age(ctx, { minScale: 0.6, maxWidth: "infinity", frameAlign: "trailing", textAlign: "trailing" })) : null, body);
};

{ const call = connector.call, json = t => { try { const x = typeof t === "string" ? JSON.parse(t) : t; return typeof x === "object" ? x : null; } catch {} }, inner = d => (d && Object.keys(d).join() === "result" ? json(d.result) : null); connector.call = async (tool, input) => { const r = await call(tool, input), d = inner(r.data) ?? json(r.text) ?? (r.text[0] === "{" ? json("[" + r.text.replace(/\}\s*\n\{/g, "},{") + "]") : null) ?? r.data; return { text: r.text, data: d?.result === null && Object.keys(d).length === 1 ? null : inner(d) ?? d }; }; }
const read = async (ctx, tool, input) => { const s = ctx.state; if (s.byTap && !ctx.isTap) return null; if (s.tapUntil > ctx.now) input = s.tapInput; try { const r = await connector.call(tool, input); if (s.tapInput && !s.tapUntil) s.byTap = s.tapInput = null; s.tapUntil = 0; return s.byTap && !r.text && !r.data ? null : r; } catch (e) { if (e.confirm) { s.tapUntil = ctx.now + 20000; s.tapInput = input; } else if (!e.message.endsWith("only in an action, after a tap")) throw e; s.byTap = true; return null; } };

widget = {
  layout: 2,
  initialState: { events: [], from: 0, to: 0, at: 0, page: null, week: {}, byTap: null, tapUntil: 0, tapInput: null, holidays: {}, monday: false, kinds: {}, tap: 0 },
  refreshMinutes: EVERY,
  leftOut: { small: ["refresh", "turn", "view"], medium: ["view"] },
  async load(ctx) {
    const p = partsOf(dayOf(ctx.now, ctx.timeZone)), from = dayAt(p.year, p.month, 1) - 6, to = dayAt(p.year, p.month + 3, 1) + 5;   // 週日或週一開始都夠
    const r = await read(ctx, "list_events", { from: iso(from), to: iso(to) });   // 這個月和後兩個月
    if (!r) return;
    const list = r.data && r.data.events;
    if (!Array.isArray(list)) throw new Error("list_events gave another shape");
    ctx.state.events = list.map(eventOf).filter(e => e.start >= 0 && e.end >= from).slice(0, 300);
    const { holidays, monday, kinds } = r.data, some = (o, test, most) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([, v]) => test(v)).slice(0, most));
    const names = some(holidays, v => typeof v === "string" && v, 60), colors = some(kinds, v => v && pair(v.fill) && pair(v.mark), 12);
    for (const d in names) names[d] = names[d].slice(0, 8);
    for (const k in colors) colors[k] = { fill: colors[k].fill, mark: colors[k].mark };
    Object.assign(ctx.state, { from, to, at: ctx.now, holidays: names, monday: monday === true, kinds: colors });
    while (ctx.state.events.length > 20 && [...JSON.stringify(ctx.state)].reduce((n, c) => n + (c > "\u07ff" ? 3 : 1), 0) > 60000) ctx.state.events.length -= 20;   // 最多存 64 KB
  },
  // 換日、行程開始前一小時、開始、結束時換畫面
  timeline(ctx) {
    const d = new Date(ctx.now), { today, next, all: list } = lookAt(ctx), busy = list.filter(e => e.start > today - 38 && e.start < today + 38).length > 50, at = time => new Date(d.getFullYear(), d.getMonth(), d.getDate(), +time.slice(0, 2), +time.slice(3)).getTime() + 1000;
    const turns = next.filter(e => e.time).flatMap(e => [e.start === today ? at(e.time) - 3600000 : 0, e.start === today ? at(e.time) : 0, e.end === today ? at(lastOf(e)) : 0]);
    const all = [...new Set([ctx.state.tapUntil || 0, ctx.state.page ? ctx.state.page.until : 0, ...turns])].filter(x => x > ctx.now).sort((a, b) => a - b).slice(0, busy ? 2 : 4);   // 太多張會超過 iPhone 給小工具的記憶體，行程多時再少一點
    const nights = midnights(ctx.now, busy ? 1 : 2);
    // 剛按過按鈕：iPhone 要把這裡的每一張都畫完才換畫面，所以只排最近的一張（快換日時多一張），到時候會再排完整的
    if (ctx.now - (ctx.state.tap || 0) < 60000) { const soonest = Math.min(all[0] ?? Infinity, ctx.now + 600000, nights[0].at); return [{ at: soonest, state: {} }, ...nights.slice(0, 1).filter(x => x.at > soonest && x.at - ctx.now < 21600000)]; }
    return [...all.map(x => ({ at: x, state: {} })), ...nights].sort((a, b) => a.at - b.at).filter((x, i, l) => !i || x.at > l[i - 1].at);
  },
  relevantNow(ctx) {
    const { today, clock, next } = lookAt(ctx), min = s => +s.slice(0, 2) * 60 + +s.slice(3);
    return next.some(e => e.time && e.start === today && min(e.time) >= min(clock) && min(e.time) - min(clock) <= 60);
  },
  actions: {
    async refresh(ctx) { ctx.isTap = true; ctx.state.tap = ctx.now; return widget.load(ctx); },
    turn(ctx, { by }) { ctx.state.tap = ctx.now; const n = pageOf(ctx) + by; if (holds(ctx, n)) ctx.state.page = { family: ctx.family, n, until: ctx.now + 600000 }; },
    view(ctx) { const s = ctx.state; s.tap = ctx.now; s.week = { ...s.week, [ctx.family]: !s.week[ctx.family] }; s.page = null; },
  },
  render(ctx) {
    const f = ctx.family, H = ctx.height, wide = f === "extraWide", medium = f === "medium", full = f === "extraLarge";
    if (f === "small") return small(ctx);
    const W = wide ? 342 : ctx.width, x = 11, w = W - 22, y = medium ? 9 : wide ? 16 : 12, s = ctx.state, oneWeek = isWeek(ctx);
    const n = pageOf(ctx), weeks = weeksAt(ctx, n), first = weeks[0][0].day, last = weeks[weeks.length - 1][6].day, a = partsOf(first), b = partsOf(last), p = partsOf(weeks[0][6].day);
    const title = oneWeek ? a.month + "月" + a.n + "日–" + (a.month === b.month ? "" : b.month + "月") + b.n + "日" : p.year + "年" + p.month + "月";
    const shows = s.events.some(e => e.start <= last && e.end >= first), none = missing(ctx, shows, medium ? "這個禮拜沒有行程" : "沒有行程"), see = lookAt(ctx), coming = see.next.find(e => e.start > last);
    const words = inWords(ctx), month = n && !oneWeek ? formatOf("en-US", { timeZone: "UTC", month: "short" }).format(new Date(weeks[0][6].day * DAY)) : "", under = [month, medium ? "" : none].filter(Boolean).join(" ");
    const note = under ? t(under, 11, "regular", { color: gray }) : s.byTap ? null : age(ctx, { font: 11, maxWidth: "infinity", textAlign: "center" });
    const seg = medium ? (words ? 72 : 32) : words ? 144 : 104, nav = w - seg - 8, body = y + 32 + (wide ? 4 : medium ? 6 : 8), foot = 22 + rowsOf(ctx) * ROW, h = (full ? H - foot - 24 : H - (medium ? 8 : 10)) - body;
    const face = (name, on) => t(name, 15, "semibold", { width: 32, height: 32, color: on ? ground : gray, ...(on ? { background: ink, clip: "circle" } : {}) });
    return ZStack({ ...root, fullBleed: true, padding: 0, align: "topLeading", frameAlign: "topLeading" },
      HStack({ spacing: 0, width: nav, height: 32, background: PILL, clip: "capsule", offset: { x, y } }, flip(-1, holds(ctx, n - 1)),
        Link(SITE, VStack({ spacing: 0, width: nav - 64, height: 32 }, t(title, note ? 13 : 17, "semibold", { accentable: true, minScale: 0.7 }), note)), flip(1, holds(ctx, n + 1))),
      HStack({ spacing: medium ? 0 : 4, width: seg, height: 32, background: PILL, clip: "capsule", offset: { x: x + nav + 8, y } }, medium ? null : Button({ action: "view", label: oneWeek ? "看一個月" : "看一個禮拜" }, HStack({ spacing: 4, width: 68, height: 32 }, face("月", !oneWeek), face("週", oneWeek))), reload(ctx, { frameAlign: "center", color: ink })),
      box(x, body, w, h, Link(SITE, box(0, 0, w, h, oneWeek && !medium ? agenda(ctx, weeks[0], w, h) : grid(ctx, weeks, w, h)))),
      medium && none ? VStack({ spacing: 6, width: w, height: 54, offset: { x, y: 92 } }, t(none, 15, "regular", { color: gray }), coming ? t("下一個：" + sayWhen(coming, see) + " " + coming.title, 13, "regular", { privacy: true, padding: { horizontal: 8 } }) : null) : null,
      full ? box(20, H - foot - 16, ctx.width - 40, foot, soon(ctx, ctx.width - 40)) : null,
      wide ? box(W + 32, 16, ctx.width - W - 52, H - 32, nextList(ctx)) : null);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const { next, today } = lookAt(ctx), n = next.filter(e => e.start <= today).length; return VStack({ spacing: 0 }, Icon("calendar", { font: 17, label: "今天的行程" }), t(n, 20, "semibold", { color: "primary", minScale: 0.6 })); },
    rectangular: ctx => {
      const see = lookAt(ctx), [e, after] = see.next, tall = e && fitted(e.title, 150, 2, 15).lines > 1, line = (s, o) => Text(s, { font: 15, lineLimit: 1, ...LEFT, ...o });
      return VStack({ align: "leading", spacing: 0, ...LEFT }, e ? [line(e.title, { weight: "semibold", privacy: true, lineLimit: tall ? 2 : 1, textAlign: "leading" }), line(sayWhen(e, see)), after && !tall ? line(after.title, { color: "secondary", privacy: true }) : null] : [line("每週行程", { weight: "semibold" }), line("接下來沒有行程")]);
    },
    inline: ctx => { const see = lookAt(ctx), e = see.next[0]; return Text(e ? (sayWhen(e, see) + " " + e.title).slice(0, 24) : "接下來沒有行程", e ? { privacy: true } : {}); },
  },
};
