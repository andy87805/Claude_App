// 汐暮澪音展示頁。SPDX-License-Identifier: AGPL-3.0-only
import { createPlayer, parseRigManifest } from './player/index.js';
const $ = (id) => document.getElementById(id), stage = $('stage'), canvas = $('view');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rig = await (await fetch('mione/rig.json')).json(), render = await (await fetch('mione/render.json')).json();

// 圖層先抓成 blob，畫進 WebGL 時才不會有跨來源問題；同時回報進度
let done = 0; const urls = {};
await Promise.all(rig.parts.map(async (p) => {
  urls[p.id] = URL.createObjectURL(await (await fetch('mione/' + p.src.slice(2))).blob());
  $('load').textContent = `正在點燈… ${++done}/${rig.parts.length}`; p.src = urls[p.id];
}));
const player = await createPlayer(canvas, { manifest: parseRigManifest(rig, 'mione'), renderConfig: render, autoPlay: false, cursorFollow: true, renderOptions: { backgroundStyle: 'transparent' } });
$('load').remove();

/* 鏡頭：平常從頭頂看到提燈，近看時只拍到胸口 */
let view = { s: 1, x: 0, y: 0 }, near = false;
const frame = () => {
  const w = stage.clientWidth, h = stage.clientHeight, W = 864, H = 1152, [HEAD, FEET, wide] = near ? [66, 372, 300] : [66, 822, 452];
  const top = w < 700 ? 108 : 22, floor = $('dock').offsetTop + 6, s = Math.min((floor - top) / (FEET - HEAD), w / wide);
  view = { s, x: w / 2 - W / 2 * s, y: floor - FEET * s };
  player.setView({ zoom: s / Math.min(w / W, h / H), panX: 0, panY: 1 - (2 * view.y + H * s) / h });
};
new ResizeObserver(frame).observe(stage); frame();
$('near').onclick = () => { near = !near; $('near').textContent = near ? '看全身' : '近看'; frame(); };

/* 表情 */
let mood = 'calm';
const setMood = (id) => { mood = id; player.setExpression(id); for (const b of $('faces').children) b.setAttribute('aria-pressed', b.dataset.id === id); };
$('faces').append(...rig.expressions.map((e) => Object.assign(document.createElement('button'), { textContent: e.nameZh, type: 'button', onclick: () => setMood(e.id) })));
[...$('faces').children].forEach((b, i) => { b.dataset.id = rig.expressions[i].id; }); setMood('calm');

/* 夜晚 */
const night = (on) => { stage.classList.toggle('night', on); $('night').setAttribute('aria-pressed', on); };
$('night').onclick = () => night(!stage.classList.contains('night'));
night(document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches));

/* 說話：把文字轉成嘴型 */
let lip = null, sayTimer = 0;
const SHAPES = { A: [0.95, 0.2, 0], I: [0.35, 0.9, 0], U: [0.3, -0.2, 0.95], E: [0.55, 0.6, 0], O: [0.65, -0.1, 0.8], REST: [0, 0.3, 0] };
const words = async (text) => {
  const { buildVisemeTimelineSync } = await import('./player/lipsync.js');
  if (/[\u4e00-\u9fff]/.test(text) && !self.pinyinPro) await new Promise((ok) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pinyin-pro@3.26.0/dist/index.js'; s.onload = s.onerror = ok; document.head.append(s); });
  return buildVisemeTimelineSync(text, self.pinyinPro ? { pinyin: self.pinyinPro.pinyin } : {}).segments.map((q) => ({ viseme: q.viseme, startMs: q.startMs, endMs: q.startMs + q.durMs }));
};
const speak = async (text, voice = true) => {
  if (!text.trim()) return;
  clearTimeout(sayTimer); $('say').textContent = text; $('say').hidden = false;
  let line = []; try { line = await words(text); } catch { /* 沒有嘴型資料時用下面的備用節奏 */ }
  if (!line.length) line = [...text].map((c, i) => ({ startMs: i * 190, endMs: i * 190 + 170, viseme: 'AIUEO'[c.charCodeAt(0) % 5] }));
  lip = { line, t0: performance.now() };
  sayTimer = setTimeout(() => { $('say').hidden = true; }, line.at(-1).endMs + 1800);
  if (voice && self.speechSynthesis) try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-TW'; u.pitch = 1.2; speechSynthesis.speak(u); } catch { /* 沒有語音就只動嘴 */ }
};
$('speak').onsubmit = (e) => { e.preventDefault(); speak($('line').value); };

/* 點角色：頭、提燈 */
canvas.onclick = (e) => {
  const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left - view.x) / view.s, y = (e.clientY - r.top - view.y) / view.s;
  if (Math.abs(x - 252) < 46 && y > 636) { night(!stage.classList.contains('night')); return; }
  if (Math.abs(x - 432) < 82 && y > 72 && y < 184) { pet = performance.now(); setMood('laugh'); speak('嘿嘿，好癢。', false); setTimeout(() => mood === 'laugh' && setMood('calm'), 2200); }
};
let pet = -1e9;

/* 滑桿 */
const manual = {}, sliders = [['ParamAngleX', '頭：左右', -30, 30], ['ParamAngleY', '頭：上下', -30, 30], ['ParamAngleZ', '歪頭', -30, 30], ['ParamBodyAngleZ', '身體傾斜', -10, 10], ['ParamArmR', '提燈的手', -1, 1], ['ParamArmL', '另一隻手', -1, 1], ['ParamMouthOpenY', '張嘴', 0, 1], ['ParamEyeBallX', '眼神', -1, 1]];
$('rows').innerHTML = sliders.map(([id, name, a, b]) => `<label for="s-${id}">${name}<input type="range" id="s-${id}" min="${a}" max="${b}" step="${(b - a) / 100}" value="0"></label>`).join('');
$('rows').oninput = (e) => { manual[e.target.id.slice(2)] = +e.target.value; player.setCursorFollow(false); act(false); };
$('reset').onclick = () => { for (const k in manual) delete manual[k]; for (const i of $('rows').querySelectorAll('input')) i.value = 0; act(false); player.setCursorFollow(true); setMood('calm'); };
let acting = 0; const act = (on) => { acting = on ? performance.now() : 0; $('show').setAttribute('aria-pressed', !!on); };
$('show').onclick = () => { act(!acting); if (acting) stage.scrollIntoView(); };

/* 圖層 */
const shown = Object.fromEntries(rig.parts.map((p) => [p.id, true]));
const layer = (id, on) => { shown[id] = on; player.setPartState(id, { visible: on }); $('p-' + id).setAttribute('aria-pressed', on); };
for (const p of rig.parts) {
  const b = Object.assign(document.createElement('button'), { id: 'p-' + p.id, type: 'button', onclick: () => layer(p.id, !shown[p.id]) }), img = Object.assign(new Image(), { src: urls[p.id], alt: '' });
  b.append(img, p.nameZh); b.setAttribute('aria-pressed', true); $('parts').append(b);
}
const sets = { 全部放回: () => true, 只看後髮: (p) => p.id === 'back_hair', 拿掉前髮: (p) => !/hair_side|bangs|hairpin/.test(p.id), 只留身體: (p) => !['hair', 'head', 'face'].includes(p.group) && p.id !== 'hairpin' };
$('sets').append(...Object.entries(sets).map(([name, keep]) => Object.assign(document.createElement('button'), { textContent: name, type: 'button', onclick: () => { for (const p of rig.parts) layer(p.id, keep(p)); stage.scrollIntoView(); } })));

/* 每一格 */
let last = performance.now(), moved = last, open = 0, form = 0, round = 0;
addEventListener('pointermove', () => { moved = performance.now(); }, { passive: true });
let seen = true; new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(stage);
const tick = (now) => {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!seen) return;
  const t = now / 1000, out = {}; player.clearParamOverrides();
  if (!calm) { out.ParamBodyAngleZ = Math.sin(t * 0.7) * 1.6; out.ParamBodyAngleX = Math.sin(t * 0.43) * 2; out.ParamArmR = Math.sin(t * 0.6) * 0.05; }
  if (acting) {
    const a = (now - acting) / 1000;
    Object.assign(out, { ParamAngleX: Math.sin(a * 0.9) * 26, ParamAngleY: Math.sin(a * 0.6 + 1) * 14, ParamAngleZ: Math.sin(a * 0.75) * 12, ParamBodyAngleZ: Math.sin(a * 0.75) * 5, ParamArmR: 0.35 + Math.sin(a * 1.1) * 0.45, ParamArmL: 0.2 + Math.sin(a * 0.9) * 0.4 });
    const id = rig.expressions[Math.floor(a / 2.6) % rig.expressions.length].id; if (id !== mood) setMood(id);
  } else if (!calm && now - moved > 5000 && !Object.keys(manual).length) player.setCursor(Math.sin(t * 0.5) * 0.45, Math.sin(t * 0.37) * 0.22);
  if (now - pet < 900 && !calm) out.ParamAngleZ = Math.sin((now - pet) / 110) * 7;
  let target = [0, 0, 0];
  if (lip) {
    const ms = now - lip.t0, seg = lip.line.find((q) => ms >= q.startMs && ms < q.endMs);
    if (seg) target = SHAPES[seg.viseme] ?? SHAPES.A;
    if (ms > lip.line.at(-1).endMs + 250) lip = null;
    const k = 1 - Math.exp(-dt * 22); open += (target[0] - open) * k; form += (target[1] - form) * k; round += (target[2] - round) * k;
    Object.assign(out, { ParamMouthOpenY: open, ParamMouthForm: form, ParamMouthFunnel: round });
  }
  player.setParams({ ...out, ...manual }); player.step(dt, t);
};
requestAnimationFrame(tick);
self.mione = { view: () => ({ scale: view.s, head: view.y + 72 * view.s, chin: view.y + 254 * view.s, lamp: view.y + 810 * view.s, dock: $('dock').offsetTop }), player, setMood, speak, act, night };
