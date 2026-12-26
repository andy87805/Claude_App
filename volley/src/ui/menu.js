// 主選單（上下黑條、左側傾斜按鈕、各分頁）、結算、暫停
import { TEAM_STYLE, ROSTER } from '../data/roster.js';
import { STAGES } from '../data/stages.js';
import { sideOf, homeTeam } from '../data/sides.js';
import { QUALITY } from '../render/quality.js';
import { DEFAULTS } from '../settings.js';
import { DEFAULT_KEYS, rebind, bindable, keyName, mainKey } from '../input/bindings.js';
import { shoutText } from '../input/keys.js';
import { loadStats } from '../stats.js';
import { h, button, picture } from './dom.js';
import { icon, crosshair, keycap } from './icons.js';
import { OPTIONS, loadChoice, saveChoice, validCharacter } from './choice.js';
import { t, LANGS, getLang } from './text.js';

function chips(items, current, onPick, cls = '') {
  const group = h('div', `chips ${cls}`);
  for (const [value, label] of items) {
    const b = button('', 'chip', () => {
      for (const c of group.children) c.setAttribute('aria-pressed', String(c === b));
      onPick(value);
    });
    b.append(label);
    b.setAttribute('aria-pressed', String(value === current));
    group.append(b);
  }
  return group;
}
const row = (label, note, control) => h('div', 'row', h('div', 'row-label', h('span', '', label), note ? h('small', '', note) : null), control);

function slider(label, value, [min, max, step], text, onInput) {
  const s = h('input', 'range'), out = h('span', 'range-value', text(value)), fill = () => s.style.setProperty('--v', `${((s.value - min) / (max - min)) * 100}%`);
  Object.assign(s, { type: 'range', min, max, step, value });
  s.setAttribute('aria-label', label);
  s.addEventListener('input', () => { const v = Number(s.value); out.textContent = text(v); fill(); onInput(v); });
  fill();
  return h('div', 'range-box', s, out);
}
function toggle(label, value, onChange) {
  const b = button('', 'switch', () => { value = !value; b.setAttribute('aria-checked', String(value)); onChange(value); });
  b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(value)); b.setAttribute('aria-label', label);
  return b;
}
const percent = (v) => `${Math.round(v * 100)}%`;

// 按鍵設定分成三組：[動作, 文字代號, 說明代號]
const KEY_GROUPS = [
  ['keysMove', [['forward', 'kForward', 'kForwardSub'], ['back', 'kBack', 'kBackSub'], ['left', 'kLeft', 'kCurveSub'], ['right', 'kRight', 'kCurveSub'], ['sprint', 'kSprint'], ['strafe', 'kStrafe', 'kStrafeSub'], ['jump', 'kJump', 'kJumpSub']]],
  ['keysBall', [['hit', 'kHit', 'kHitSub'], ['set', 'kSet', 'kSetSub'], ['dive', 'kDiveBlock', 'kDiveBlockSub'], ['reset', 'kReset'], ['camera', 'kCamera']]],
  ['keysTalk', Array.from({ length: 9 }, (_, i) => [`shout${i + 1}`])],
];
let stopCapture = null; // 正在等玩家按鍵的那一格；換頁或關掉面板時要取消

/** 按鍵設定頁。點一格再按想要的鍵；Esc 取消、Backspace 清空 */
function keysPage(app, redraw) {
  const keys = () => app.settings.keys, note = h('p', 'key-note', t('keysHelp'));
  function capture(cell, action, slot) {
    stopCapture?.();
    const off = new AbortController(), opt = { capture: true, signal: off.signal };
    const stop = () => { off.abort(); stopCapture = null; cell.classList.remove('wait'); cell.replaceChildren(label(keys()[action][slot])); };
    const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const pick = (code) => {
      if (code !== null && !bindable(code)) { note.textContent = t('keysFixed'); note.classList.add('warn'); return; }
      stop();
      app.set('keys', rebind(keys(), action, slot, code));
      redraw();
    };
    stopCapture = stop;
    cell.classList.add('wait');
    cell.textContent = t('keysPress');
    window.addEventListener('keydown', (e) => { eat(e); if (e.repeat) return; if (e.code === 'Escape') stop(); else pick(e.code === 'Backspace' ? null : e.code); }, opt);
    window.addEventListener('mousedown', (e) => {
      eat(e);
      // 這一下已經當成按鍵用掉了，後面跟著的 click、右鍵選單、上一頁都不要再發生
      const quiet = new AbortController(), once = { capture: true, signal: quiet.signal };
      window.addEventListener('mouseup', () => setTimeout(() => quiet.abort(), 60), once); // 要排在 eat 前面，不然輪不到它
      for (const type of ['click', 'auxclick', 'contextmenu', 'mouseup']) window.addEventListener(type, eat, once);
      pick(`Mouse${e.button}`);
    }, opt);
    window.addEventListener('blur', stop, { signal: off.signal });
  }
  const label = (code) => (code ? keyName(code, getLang()) : '—');
  const cell = (action, slot) => {
    const b = button('', 'key', () => capture(b, action, slot));
    b.append(label(keys()[action][slot]));
    b.classList.toggle('missing', !mainKey(keys(), action));
    b.dataset.key = `${action}-${slot}`;
    return b;
  };
  const line = ([action, name, sub]) => row(name ? t(name) : shoutText(Number(action.slice(5))), sub ? t(sub) : '', h('div', 'key-pair', cell(action, 0), cell(action, 1)));
  const reset = button(t('keysReset'), 'pill dark', () => { app.click(); stopCapture?.(); app.set('keys', DEFAULT_KEYS); redraw(); });
  return [
    h('div', 'key-top', note, reset),
    ...KEY_GROUPS.flatMap(([title, list]) => [h('h3', '', t(title)), ...list.map(line)]),
    h('h3', '', t('keysFixedTitle')),
    ...[['kPause', 'Esc'], ['kFull', 'F11'], ['fps', 'F3']].map(([k, key]) => row(t(k), '', h('div', 'caps', keycap(key)))), row(t('kZoom'), '', h('div', 'caps', t('wheel'))),
  ];
}

/** 設定面板（選單與暫停共用）。@param close 有給就在底下放「返回」 */
function settingsPanel(app, close, first = 'gameplay') {
  const s = app.settings, body = h('div', 'panel-body'), tabs = h('div', 'tabs');
  const sw = (k, after) => toggle(t(k), s[k === 'controlHints' ? 'hints' : k], (v) => { app.click(); app.set(k === 'controlHints' ? 'hints' : k, v); after?.(); });
  const PAGES = {
    gameplay: () => [...['touchOutline', 'reach', 'controlHints', 'names', 'sprintToggle', 'doubleTap'].map((k) => row(t(k), t(`${k}Sub`), sw(k)))],
    crosshair: () => {
      const preview = h('div', 'cross-preview');
      const draw = () => { const c = crosshair(s.shape); c.style.setProperty('--k', s.size); c.style.setProperty('--c', s.color === 'auto' ? '#ee6cc0' : s.color); preview.replaceChildren(c); };
      const pick = (k) => (v) => { app.click(); app.set(k, v); draw(); };
      draw();
      return [preview,
        row(t('shape'), '', chips([['plus', '＋'], ['cross', '✕'], ['dot', '•']], s.shape, pick('shape'))),
        row(t('color'), '', chips([['auto', t('auto')], ...['#ffffff', '#ffe14a', '#5fd8f5', '#ff5a4e'].map((c) => { const d = h('i', 'swatch'); d.style.background = c; return [c, d]; })], s.color, pick('color'))),
        row(t('size'), '', slider(t('size'), s.size, [0.5, 2, 0.05], percent, (v) => { app.set('size', v); draw(); })), row(t('floorRing'), t('floorRingSub'), sw('floorRing'))];
    },
    cameras: () => [
      row(t('camera'), '', chips(['dynamic', 'action', 'broadcast', 'static'].map((k) => [k, t(k)]), s.camera, (v) => { app.click(); app.set('camera', v); })),
      row(t('fov'), '', slider(t('fov'), s.fov, [50, 90, 1], (v) => `${v}°`, (v) => app.set('fov', v))), row(t('shake'), t('shakeSub'), sw('shake'))],
    controls: () => keysPage(app, () => { const y = body.scrollTop; open('controls'); body.scrollTop = y; }),
    system: () => [
      row(t('display'), t('displaySub'), chips(app.displayModes.map((k) => [k, t(`d_${k}`)]), app.displayModes.includes(s.display) ? s.display : 'fullscreen', (v) => { app.click(); app.set('display', v); })),
      row(t('quality'), '', chips(Object.keys(QUALITY).map((k) => [k, t(k)]), s.quality, (v) => app.setQuality(v))),
      row(t('fps'), t('fpsSub'), sw('fps')),
      row(t('volume'), '', slider(t('volume'), s.volume, [0, 1, 0.01], percent, (v) => app.set('volume', v))),
      row(t('language'), '', chips(LANGS, s.lang, (v) => app.setLang(v)))],
  };
  const TITLE = { system: 'video' };
  let now = first;
  const open = (k) => { stopCapture?.(); now = k; for (const c of tabs.children) c.setAttribute('aria-pressed', String(c.dataset.k === k)); body.replaceChildren(...PAGES[k]()); body.scrollTop = 0; };
  for (const k of Object.keys(PAGES)) { const b = button(t(TITLE[k] ?? k), 'tab', () => { app.click(); open(k); }); b.dataset.k = k; tabs.append(b); }
  open(first);
  app.refreshSettings = () => { if (body.isConnected) open(now); };
  const reset = button(t('resetAll'), 'pill red', () => { app.click(); const keep = { quality: s.quality, lang: s.lang, stage: s.stage, display: s.display }; for (const [k, v] of Object.entries({ ...DEFAULTS, ...keep })) app.set(k, v); open(now); });
  return h('section', 'panel settings', h('header', '', icon('gear'), h('h2', '', t('settings')), reset), tabs, body, h('footer', '', close ? button(`‹ ${t('back')}`, 'back', close) : null));
}

const logo = () => h('div', 'logo', h('span', '', 'aozora', icon('ball')), h('span', '', 'volleyball'));

/**
 * 主選單。選好後回傳比賽設定（free 為自由練習）
 * @param app {settings, set, setQuality, setLang, setStage, click, onSelect(team, character), portraits}
 */
export function showMenu(root, app, from = 'play') {
  return new Promise((resolve) => {
    const choice = loadChoice();
    const screen = h('div', 'screen menu'), nav = h('nav'), main = h('main'), foot = h('footer', 'bar-bottom');
    let page = from, selected = 'local';
    const go = (p) => { app.click(); page = p; draw(); };
    const leave = (extra = {}) => { app.click(); saveChoice(choice); screen.remove(); resolve({ ...choice, ...extra }); };
    const info = () => ROSTER[choice.humanTeam][choice.character];

    // 開始頁：左側一排微微傾斜的按鈕
    function playPage() {
      const items = [['local', 'play', 'blue'], ['practice', 'target', 'green'], ['system', 'gear', 'gray'], ['help', 'help', 'gray'], ...(app.quit ? [['quit', 'quit', 'gray']] : [])];
      const act = { local: () => go('match'), practice: () => leave({ free: true }), system: () => go('system'), help: () => go('controls'), quit: () => app.quit() };
      return h('div', 'stack', ...items.map(([k, ic, tone]) => {
        const b = button('', `big-item ${tone}`, act[k]);
        b.append(icon(ic), h('span', '', h('strong', '', t(k)), h('small', '', t(`${k}Sub`))));
        const on = () => { selected = k; for (const c of b.parentElement.children) c.classList.toggle('on', c === b); };
        b.addEventListener('pointerenter', on); b.addEventListener('focus', on);
        b.classList.toggle('on', k === selected);
        return b;
      }), ...(app.slowGpu ? [h('p', 'gpu-note', t('slowGpu'))] : []));
    }
    function matchPage() {
      return h('section', 'panel', h('header', '', icon('play'), h('h2', '', t('local'))),
        h('div', 'panel-body', ...OPTIONS.map((o) => row(t(o.key), '', chips(o.items.map(([v, k]) => [v, t(k)]), choice[o.key], (v) => { choice[o.key] = v; app.click(); }))),
          row(t('stage'), '', chips(STAGES.map((s) => [s.id, t(s.id)]), app.settings.stage, (v) => { app.click(); app.setStage(v); drawFoot(); }, 'wrap'))),
        h('footer', '', button(`‹ ${t('back')}`, 'back', () => go('play')), button(t('start'), 'pill yellow primary', () => leave())));
    }
    function lockerPage() {
      const teams = chips(TEAM_STYLE.map((st, i) => [i, st.name]), choice.humanTeam, (i) => { choice.humanTeam = i; choice.character = validCharacter(i, choice.character); app.click(); draw(); });
      const cards = h('div', 'lockers', ...ROSTER[choice.humanTeam].map((p, i) => {
        const b = button('', 'locker', () => { choice.character = i; app.click(); draw(); });
        const pic = picture(app.portraits[`${choice.humanTeam}-${p.number}`]);
        b.append(h('span', 'locker-pic', pic), h('b', '', p.name), h('small', '', `#${p.number}`));
        b.setAttribute('aria-pressed', String(i === choice.character));
        return b;
      }));
      return h('section', 'panel light', h('header', '', icon('shirt'), h('h2', '', t('locker')), teams), h('div', 'panel-body', cards, h('p', 'locker-note', `${info().role}・${info().note}`)));
    }
    function profilePage() {
      const s = loadStats(), mins = Math.floor(s.seconds / 60), pic = picture(app.portraits[`${choice.humanTeam}-${info().number}`]);
      const list = [['matches', s.matches], ['wins', s.wins], ['losses', s.losses], ['winrate', `${s.matches ? Math.round((s.wins / s.matches) * 100) : 0}%`], ['points', s.points], ['spikes', s.spikes], ['blocks', s.blocks], ['receives', s.receives], ['sets', s.sets], ['aces', s.aces],
        ['playtime', mins >= 60 ? `${(mins / 60).toFixed(1)} ${t('hour')}` : `${mins} ${t('minute')}`], ['jumps', s.jumps]];
      return h('section', 'panel', h('header', '', icon('person'), h('h2', '', t('profile'))),
        h('div', 'panel-body', h('div', 'who', h('span', 'who-pic', pic), h('div', '', h('strong', '', info().name), h('span', 'who-title', `${TEAM_STYLE[choice.humanTeam].name} #${info().number}`))),
          h('dl', 'stats', ...list.flatMap(([k, v]) => [h('dt', '', t(k)), h('dd', '', String(v))]))));
    }
    const PAGES = { play: playPage, match: matchPage, locker: lockerPage, profile: profilePage, settings: () => settingsPanel(app, () => go('play')), system: () => settingsPanel(app, () => go('play'), 'system'), controls: () => settingsPanel(app, () => go('play'), 'controls') };

    function drawFoot() {
      const pill = (k, v, to) => { const b = button('', 'outline', () => go(to)); b.append(`${t(k)}: ${v}`); return b; };
      const s = loadStats(), lv = 1 + Math.floor((s.points + s.wins * 5) / 20), xp = ((s.points + s.wins * 5) % 20) / 20;
      const bar = h('i'); bar.style.width = `${xp * 100}%`;
      foot.replaceChildren(h('div', 'foot-me', h('span', '', info().name), h('small', '', h('b', '', `lv ${lv}`), h('span', 'xp', bar))), h('span', 'gap'),
        pill('player', info().name, 'locker'), pill('stage', t(app.settings.stage), 'match'), button(t('freeplay'), 'pill yellow', () => leave({ free: true })), h('small', 'version', 'v2.0'));
    }
    function draw() {
      const tab = (k, active) => { const b = button(t(k), 'nav', () => go(k)); b.setAttribute('aria-pressed', String(active)); return b; };
      const gear = button('', 'round', () => go('settings')); gear.append(icon('gear')); gear.setAttribute('aria-label', t('settings'));
      nav.replaceChildren(logo(), tab('play', page === 'play' || page === 'match'), tab('locker', page === 'locker'), tab('profile', page === 'profile'), h('span', 'gap'), gear);
      main.className = `page-${page}`;
      main.replaceChildren(PAGES[page]());
      drawFoot();
      app.onSelect(choice.humanTeam, choice.character);
    }
    app.redraw = () => draw();
    screen.append(h('header', 'bar-top', nav), main, foot);
    root.append(screen);
    draw();
  });
}

/** 比賽結束畫面 */
export function showResult(root, m, app) {
  return new Promise((resolve) => {
    const home = homeTeam(m), won = m.winner === home;
    const line = (team) => {
      const el = h('div', `result-line ${team === m.winner ? 'won' : ''}`, h('strong', '', t(team === home ? 'home' : 'away')), h('span', '', TEAM_STYLE[team].name), ...m.score.history.map((s) => h('b', s[team] > s[1 - team] ? 'hi' : '', String(s[team]))));
      el.style.setProperty('--c', sideOf(team, home).color);
      return el;
    };
    const done = (v) => { app.click(); panel.remove(); resolve(v); };
    const word = h('div', 'headline still', t(won ? 'victory' : 'defeat'));
    word.style.setProperty('--c', sideOf(won ? home : 1 - home, home).color);
    const panel = h('div', 'screen result', word, h('div', 'result-card', line(home), line(1 - home)),
      h('div', 'buttons', button(t('menu'), 'pill dark', () => done('menu')), button(t('again'), 'pill yellow primary', () => done('again'))));
    root.append(panel);
  });
}

/** 暫停畫面：回傳 'resume' 或 'menu'；再按一次 Esc 也是繼續 */
export function showPause(root, app) {
  return new Promise((resolve) => {
    const done = (v) => { stopCapture?.(); window.removeEventListener('keydown', onKey); app.click(); panel.remove(); resolve(v); };
    const onKey = (e) => { if (e.code === 'Escape' && !e.repeat) done('resume'); };
    const panel = h('div', 'screen pause');
    const draw = () => panel.replaceChildren(settingsPanel(app, null), h('div', 'buttons', button(t('menu'), 'pill dark', () => done('menu')), button(t('resume'), 'pill yellow primary', () => done('resume'))));
    app.redraw = draw;
    draw();
    root.append(panel);
    // 延後掛上，避免觸發暫停的同一個 Esc 立刻又關掉
    setTimeout(() => window.addEventListener('keydown', onKey), 0);
  });
}
