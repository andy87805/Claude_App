// 提醒事項：外觀照 iPhone 內建的「提醒事項」小工具。點一列就打勾，點左邊的數量或標題打開網站的清單。
const SITE = "https://example.com/?todos=1";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" }, P = { privacy: true };
const ORANGE = "#FF9500", ink = { light: "#000000", dark: "#FFFFFF" }, gray = { light: "#6E6E73", dark: "#98989F" }, RED = { light: "#D70015", dark: "#FF6961" };
const ground = { linear: [{ light: "#FFFFFF", dark: "#1F1F1F" }, { light: "#FFFFFF", dark: "#0C0C0C" }], from: "top", to: "bottom" };
const EVERY = 30, STAY = 2500;   // 打勾後多留 2.5 秒，看得到勾起來，也來得及取消
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });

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
/** 名稱下面那行，只有大的尺寸有位子寫 */
const whenOf = (ctx, x) => {
  if (!x.due) return null;
  const day = dayOf(x.due), left = day - dayOf(ctx.now, ctx.timeZone), d = new Date(day * DAY);
  const clock = formatOf("en-GB", { timeZone: ctx.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ctx.now));
  const name = { "-1": "昨天", 0: "今天", 1: "明天" }[left] ?? d.getUTCMonth() + 1 + "月" + d.getUTCDate() + "日 週" + "日一二三四五六"[d.getUTCDay()];
  return { text: name + (x.time ? " " + x.time : ""), late: left < 0 || (!left && !!x.time && x.time < clock) };
};

// ---- 連接器 ----
{ const call = connector.call, json = t => { try { const x = typeof t === "string" ? JSON.parse(t) : t; return typeof x === "object" ? x : null; } catch {} }, inner = d => (d && Object.keys(d).join() === "result" ? json(d.result) : null); connector.call = async (tool, input) => { const r = await call(tool, input), d = inner(r.data) ?? json(r.text) ?? (r.text[0] === "{" ? json("[" + r.text.replace(/\}\s*\n\{/g, "},{") + "]") : null) ?? r.data; return { text: r.text, data: d?.result === null && Object.keys(d).length === 1 ? null : inner(d) ?? d }; }; }
const read = async (ctx, tool, input) => { const s = ctx.state; if (s.byTap && !ctx.isTap) return null; if (s.tapUntil > ctx.now) input = s.tapInput; try { const r = await connector.call(tool, input); if (s.tapInput && !s.tapUntil) s.byTap = s.tapInput = null; s.tapUntil = 0; return s.byTap && !r.text && !r.data ? null : r; } catch (e) { if (e.confirm) { s.tapUntil = ctx.now + 20000; s.tapInput = input; } else if (!e.message.endsWith("only in an action, after a tap")) throw e; s.byTap = true; return null; } };
const str = (v, most) => (typeof v === "string" ? v.trim().slice(0, most) : "");
const take = (s, data) => {
  if (!data || !Array.isArray(data.todos)) return false;
  s.todos = data.todos.filter(x => x && x.id).slice(0, 40).map(x => ({ id: String(x.id), title: str(x.title, 80) || "沒有名稱", due: /^\d{4}-\d\d-\d\d$/.test(x.due) ? x.due : null, time: /^\d\d:\d\d$/.test(x.time) ? x.time : null, repeat: !!x.repeat }));
  s.count = Math.max(s.todos.length, Number.isInteger(data.count) ? data.count : 0);
  return true;
};
/** 剛打勾的那幾秒還照打勾前的清單畫，勾好的留在原位 */
const listOf = ctx => (ctx.state.until > ctx.now ? ctx.state.shown : ctx.state.todos);

// ---- 畫面 ----
const disc = size => Icon("list-bullets", { font: size * 0.56, weight: "bold", color: "#FFFFFF", width: size, height: size, background: ORANGE, clip: "circle", accentable: true });
const top = (ctx, size) => (ctx.state.byTap ? again(ctx) : disc(size));
const total = (ctx, font) => t(ctx.state.at ? ctx.state.count : " ", font, "bold", { design: "rounded", contentTransition: "numericText", accentable: true, minScale: 0.6 });
const label = font => t("提醒事項", font, "semibold", { color: ORANGE, ...LEFT });
const again = ctx => (ctx.state.byTap ? Button({ action: "refresh", label: "重新讀取" }, ctx.state.tapUntil > ctx.now ? t("再點一次", 13, "semibold", { height: 32, minWidth: 32 }) : Icon("arrow-clockwise", { font: 17, color: gray, width: 32, height: 32 })) : null);
const row = (ctx, x, look) => {
  const { height, font, ring, dated } = look;
  const armed = ctx.state.armed && ctx.state.armed.id === x.id && ctx.state.armed.until > ctx.now, when = dated && !x.done && whenOf(ctx, x), words = { ...P, textAlign: "leading", ...LEFT };
  return Toggle({ isOn: !!x.done, action: "tick", args: { id: x.id, due: x.due }, style: "check", tint: ORANGE, font: ring, height, ...LEFT },
    HStack({ spacing: 8, height, margin: { leading: -look.pull }, ...LEFT },
      VStack({ align: "leading", spacing: 2, ...LEFT }, t(armed ? "再點一次" : x.title, font, "regular", { ...words, lineLimit: when ? 1 : 2, color: x.done ? gray : ink }),
        when ? t(when.text, 13, "regular", { ...words, color: when.late ? RED : gray }) : null),
      x.repeat ? Icon("repeat", { font: font - 1, color: gray, label: "重複" }) : null));
};
const list = (ctx, look, head) => {
  const s = ctx.state, items = listOf(ctx);
  if (items.length) return List({ id: "todos", spacing: look.gap }, head, items.map(x => row(ctx, x, look)));
  const words = s.at ? "都做完了" : ctx.loadError ? "連不上" : s.byTap ? "還沒讀取" : "讀取中";
  return VStack({ ...FULL, align: "leading", spacing: 0 }, head ? HStack({ height: 32, ...LEFT, padding: { leading: 4 } }, label(look.name)) : null, VStack({ ...FULL, padding: { top: 8 }, margin: { bottom: 8 } }, Link(SITE, t(words, 15, "regular", { color: gray, lineLimit: 2, textAlign: "center", height: 40, padding: { horizontal: 8 } }))));
};
const root = { containerBackground: ground, tint: ORANGE, color: ink, fullBleed: true, padding: 0, ...FULL };

/** 中：跟內建的一樣，左邊圖示、數量和名稱，右邊是清單 */
const side = (ctx, look, pad) => HStack({ ...root, spacing: 0, align: "top" },
  VStack({ align: "leading", spacing: 0, width: 102, maxHeight: "infinity", padding: { leading: 18, top: 16, bottom: 17 } },
    top(ctx, 32), Spacer({ minLength: 0 }), Link(SITE, VStack({ align: "leading", spacing: 0 }, total(ctx, 28), label(15)))),
  VStack({ spacing: 0, ...FULL, padding: pad }, list(ctx, look)));
/** 小和大：圖示在左上、數量在右上，名稱下面是清單 */
const stack = (ctx, look, { icon, count, name, pad }) => VStack({ ...root, spacing: 0, align: "leading", padding: pad },
  HStack({ spacing: 8, height: icon + 4, ...LEFT, padding: { horizontal: 4 } }, top(ctx, icon), Spacer({ minLength: 0 }), Link(SITE, HStack({ height: icon + 4, minWidth: 44, frameAlign: "trailing" }, total(ctx, count)))),
  list(ctx, { ...look, name }, Header({ height: 32, padding: { leading: 4 } }, label(name))));

const views = {
  small: ctx => stack(ctx, { height: 32, font: 13, ring: 21, pull: 2, gap: 1 }, { icon: 32, count: 28, name: 15, pad: { leading: 16, trailing: 20, top: 16, bottom: 12 } }),
  medium: ctx => side(ctx, { height: 32, font: 14, ring: 24, pull: 2, gap: 6 }, { leading: 17, trailing: 20, top: 8, bottom: listOf(ctx).length > 4 ? 12 : 8 }),
  large: ctx => stack(ctx, { height: 45, font: 15, ring: 24, pull: 2, gap: 2, dated: true }, { icon: 32, count: 34, name: 17, pad: { leading: 16, trailing: 20, top: 16, bottom: 12 } }),
  extraLarge: ctx => stack(ctx, { height: 58, font: 17, ring: 26, pull: 2, gap: 0, dated: true }, { icon: 36, count: 34, name: 20, pad: { leading: 16, trailing: 20, top: 16, bottom: 12 } }),
  extraWide: ctx => side(ctx, { height: 54, font: 17, ring: 26, pull: 2, gap: 0, dated: true }, { leading: 40, trailing: 20, top: 12, bottom: 12 }),
};

widget = {
  layout: 2,
  initialState: { todos: [], count: 0, at: 0, shown: [], until: 0, armed: null, byTap: null, tapUntil: 0, tapInput: null },
  refreshMinutes: EVERY,
  async load(ctx) {
    const r = await read(ctx, "list_todos", {});
    if (!r) return;
    if (!take(ctx.state, r.data)) throw new Error("list_todos gave another shape");
    ctx.state.at = ctx.now;
  },
  // 打勾後 iPhone 會把排好的每一張都重畫，所以只排一張：勾好的那個消失
  timeline(ctx) {
    const { until, armed } = ctx.state;
    return [until, armed && armed.until, ctx.state.tapUntil].filter(x => x > ctx.now).sort((a, b) => a - b).map(at => ({ at, state: {} }));
  },
  actions: {
    async refresh(ctx) { ctx.isTap = true; return widget.load(ctx); },
    async tick(ctx, a) {
      const s = ctx.state, before = listOf(ctx), x = before.find(x => x.id === a.id);
      if (!x) return;
      const done = !x.done;
      let r;
      try { r = await connector.call("set_todo", { id: x.id, done, due: x.due }); } catch (e) { if (!e.confirm) throw e; s.armed = { id: x.id, until: ctx.now + 20000 }; return; }
      s.armed = null;
      s.shown = before.map(y => (y === x ? { ...y, done } : y));
      if (!take(s, r.data)) { s.todos = s.shown.filter(y => !y.done); s.count = Math.max(0, s.count + (done ? -1 : 1)); }
      s.until = ctx.now + STAY;
    },
  },
  render(ctx) { return (views[ctx.family] ?? views.medium)(ctx); },
  extraWide: ctx => views.extraWide(ctx),
};
