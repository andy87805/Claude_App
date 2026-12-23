// 主選單：首頁（開始、設定、操作方式、選車隊）、設定頁、操作方式頁。只管畫面與設定值，比賽本身由 main.js 處理。
import { TEAMS } from './race.js';
import { applyTheme, teamTheme, css } from './menutheme.js';

const $ = (s) => document.querySelector(s);
const SKILL = { 0.88: '新手', 0.92: '業餘', 0.95: '職業', 0.99: '傳奇' };

export class Menu {
  /** o：{ settings, tracks, trackId, pickTrack(id), save(), changed(key), start(timeTrial), volume(v), pad(key, v), best() 最快圈文字或 ''、
   *  touch 是不是觸控裝置, tilt(v) 傾斜靈敏度 } */
  constructor(o) {
    this.o = o;
    this.el = $('#menu');
    this.slab = $('#menu .slab');
    /** 沒有被選單蓋住的畫面範圍（0–1），鏡頭用它把車放在正中間 */
    this.free = { x: 0, y: 0, w: 1, h: 1 };
    this.opener = null;
    this.buildSettings();
    this.buildTeams();
    this.buildTracks();
    this.buildWeather();
    $('#btn-watch').addEventListener('click', () => o.watch());
    $('#btn-start').addEventListener('click', () => o.start(false));
    $('#btn-trial').addEventListener('click', () => o.start(true));
    for (const b of this.el.querySelectorAll('[data-open]')) b.addEventListener('click', () => { this.opener = b; this.open(b.dataset.open); });
    for (const b of this.el.querySelectorAll('[data-back]')) b.addEventListener('click', () => this.back());
    addEventListener('keydown', (e) => this.onKey(e));
    new ResizeObserver(() => this.measure()).observe(this.slab);
    addEventListener('resize', () => this.measure());
    this.refresh();
  }

  get shown() { return this.el.classList.contains('show'); }

  /** 回到主選單時呼叫：顯示首頁、更新摘要與最快圈 */
  show() { this.open('home'); this.refresh(); this.measure(); $('#btn-start').focus({ preventScroll: true }); }

  open(view) {
    this.el.dataset.view = view;
    for (const v of this.el.querySelectorAll('.view')) v.hidden = v.id !== 'view-' + view;
    this.slab.scrollTop = 0;
    if (view !== 'home') $(`#view-${view} [data-back]`).focus({ preventScroll: true });
  }

  back() {
    this.open('home');
    this.refresh();
    (this.opener || $('#btn-start')).focus({ preventScroll: true });
  }

  refresh() {
    const s = this.o.settings, best = this.o.best();
    $('#race-summary').textContent = `${s.laps} 圈，${s.aiCount} 台對手，${SKILL[s.aiSkill] || '自訂'}`;
    $('#trial-summary').textContent = best ? `你的最快圈 ${best}` : '自己跑，留下第一個圈速';
  }

  measure() {
    if (!this.shown) return;
    const r = this.slab.getBoundingClientRect(), w = innerWidth, h = innerHeight;
    // 直向手機：面板在下半部；其他：面板在左邊
    if (r.width > w * 0.9) this.free = { x: 0, y: 0, w: 1, h: Math.max(0.25, r.top / h) };
    else this.free = { x: r.right / w, y: 0, w: 1 - r.right / w, h: 1 };
  }

  onKey(e) {
    if (!this.shown) return;
    if (e.code === 'Escape' && this.el.dataset.view !== 'home') { this.back(); return; }
    const at = document.activeElement;
    if (at && at.type === 'range') return; // 滑桿自己用方向鍵
    const team = at && at.closest('.numbers'), seg = at && at.closest('.seg'), circuit = at && at.closest('.tracks, .skies');
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 }[e.code];
    if (!step) return;
    if (/Left|Right/.test(e.code)) {
      if (seg || team) { const n = step > 0 ? at.nextElementSibling : at.previousElementSibling; if (n) { n.focus(); n.click(); } }
      // 賽道只移動焦點、按 Enter 才換：換賽道要重新載入，不能一按方向鍵就觸發
      if (circuit) { const n = step > 0 ? at.nextElementSibling : at.previousElementSibling; if (n) n.focus(); }
      return;
    }
    // 上下鍵：一組選項只停一次（停在目前選的那個）
    const list = [...this.el.querySelectorAll('button, input')].filter((b) => b.offsetParent
      && (!b.closest('.seg, .numbers, .tracks, .skies') || b.getAttribute('aria-pressed') === 'true'));
    let i = list.indexOf(at);
    const group = seg || team || circuit;
    if (i < 0 && group) i = list.findIndex((b) => group.contains(b));
    const n = list[(i + step + list.length) % list.length];
    if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' }); }
  }

  // ---------------------------------------------------------- 設定
  buildSettings() {
    const { settings, save, changed, volume, pad, touch, tilt } = this.o;
    const seg = (id, key, values, fmt) => {
      const el = $('#opt-' + id);
      el.innerHTML = values.map((v) => `<button type="button" data-v="${v}">${fmt(v)}</button>`).join('');
      const sync = () => { for (const b of el.children) b.setAttribute('aria-pressed', String(settings[key]) === b.dataset.v); };
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.getAttribute('aria-pressed') === 'true') return;
        settings[key] = values.find((v) => String(v) === b.dataset.v);
        save(); sync(); changed(key);
      });
      sync();
      return sync;
    };
    seg('laps', 'laps', [3, 5, 10, 20], (v) => v);
    seg('ai', 'aiCount', [3, 5, 9], (v) => v);
    seg('skill', 'aiSkill', [0.88, 0.92, 0.95, 0.99], (v) => SKILL[v]);
    seg('quality', 'quality', [0, 1, 2], (v) => ['低', '中', '高'][v]);
    for (const k of ['tc', 'abs', 'autoGears', 'steerAssist', 'ghost']) seg(k, k, [true, false], (v) => (v ? '開' : '關'));
    const slider = (id, key, apply) => {
      const el = $('#opt-' + id), out = $(`#opt-${id}-v`);
      const show = () => {
        out.textContent = Math.round(settings[key] * 100) + '%';
        el.style.setProperty('--at', (el.value - el.min) / (el.max - el.min));
        apply(settings[key]);
      };
      el.value = settings[key];
      show();
      el.addEventListener('input', () => { settings[key] = +el.value; show(); save(); });
    };
    slider('volume', 'volume', volume);
    $('#group-phone').hidden = !touch;
    this.syncSteer = seg('touchSteer', 'touchSteer', ['buttons', 'tilt'], (v) => ({ buttons: '按鈕', tilt: '傾斜手機' }[v]));
    slider('tiltsens', 'tiltSens', tilt);
    slider('padsens', 'padSteerSens', (v) => pad('steerSens', v));
    slider('paddz', 'padDeadzone', (v) => pad('deadzone', v));
  }

  /** 轉向方式被程式改掉時（例如沒有感應器）更新按鈕，並說明原因（空字串 = 不顯示） */
  phoneNote(text) {
    this.syncSteer();
    $('#phone-note').textContent = text;
    $('#phone-note').hidden = !text;
  }

  // ---------------------------------------------------------- 車隊：一排號碼牌
  buildTeams() {
    const { settings, save, changed } = this.o, el = $('#opt-team');
    el.innerHTML = TEAMS.map((t, i) => {
      const c = teamTheme(t);
      return `<button type="button" data-i="${i}" aria-label="${t.name}，${t.number} 號" title="${t.name}" style="--p:${css(c.paint)};--n:${css(c.mark)};--s:${css(c.stripe)}">${t.number}</button>`;
    }).join('');
    const sync = () => {
      const t = TEAMS[settings.playerTeam];
      for (const b of el.children) b.setAttribute('aria-pressed', +b.dataset.i === settings.playerTeam);
      $('#team-number').textContent = t.number;
      $('#team-name').textContent = t.name;
      applyTheme(t);
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || +b.dataset.i === settings.playerTeam) return;
      settings.playerTeam = +b.dataset.i;
      save(); sync(); changed('playerTeam');
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    sync();
  }

  // ---------------------------------------------------------- 選賽道
  buildTracks() {
    const { tracks, trackId, pickTrack } = this.o, el = $('#track-pick');
    el.innerHTML = tracks.map((t) => `<button type="button" data-track="${t.id}" aria-pressed="${t.id === trackId}">
      <svg viewBox="-4 -4 ${t.size[0] + 8} ${t.size[1] + 8}" preserveAspectRatio="xMinYMid" aria-hidden="true"><path d="${t.outline}"/><path class="start" d="${t.start}"/></svg><span>${t.name}</span></button>`).join('');
    $('#track-info').textContent = tracks.find((t) => t.id === trackId).info;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && b.dataset.track !== trackId) pickTrack(b.dataset.track);
    });
  }

  /** 天氣：和賽道一樣要重新載入，所以方向鍵只移動焦點 */
  buildWeather() {
    const { weather, pickWeather } = this.o, el = $('#weather-pick');
    el.innerHTML = [['sun', '晴天'], ['rain', '雨夜']].map(([id, name]) => `<button type="button" data-weather="${id}" aria-pressed="${id === weather}">${name}</button>`).join('');
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.weather !== weather) pickWeather(b.dataset.weather); });
  }
}
