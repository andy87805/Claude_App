// 標題選單（含選角）、結算、暫停
import { TEAM_STYLE, ROSTER } from '../data/roster.js';
import { QUALITY } from '../render/quality.js';
import { crestIcon } from './crest.js';
import { h, button } from './dom.js';

const STORE_KEY = 'aozora-volley:menu';
export const DEFAULT_CONFIG = { mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: 0, character: 0 };

const OPTIONS = [
  { key: 'mode', label: '人數', items: [['1v1', '1 對 1'], ['2v2', '2 對 2'], ['3v3', '3 對 3']] },
  { key: 'difficulty', label: '難度', items: [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']] },
  { key: 'format', label: '賽制', items: [['quick', '快速 15 分一局'], ['standard', '標準 25 分三戰兩勝']] },
];
const VALID = { ...Object.fromEntries(OPTIONS.map((o) => [o.key, o.items.map(([v]) => v)])), humanTeam: [0, 1], character: [0, 1, 2] };

export function loadChoice() {
  const out = { ...DEFAULT_CONFIG };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    for (const k in VALID) if (VALID[k].includes(saved[k])) out[k] = saved[k];
  } catch { /* 存檔壞了就用預設 */ }
  return out;
}

function saveChoice(c) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(c)); } catch { /* 無痕模式等情況存不了就算了 */ }
}

function chips(items, current, onPick) {
  const group = h('div', 'chips');
  for (const [value, label] of items) {
    const b = button(label, 'chip', () => {
      for (const c of group.children) c.setAttribute('aria-pressed', String(c === b));
      onPick(value);
    });
    b.setAttribute('aria-pressed', String(value === current));
    group.append(b);
  }
  return group;
}

const row = (label, content) => h('div', 'row', h('span', 'row-label', label), content);

function volumeSlider(app) {
  const s = h('input', 'volume');
  s.type = 'range'; s.min = 0; s.max = 100; s.value = Math.round(app.settings.volume * 100);
  s.setAttribute('aria-label', '音量');
  s.addEventListener('input', () => app.setVolume(Number(s.value) / 100));
  s.addEventListener('change', () => app.click());
  return s;
}

/**
 * 標題選單，按「開始比賽」後回傳設定
 * @param app {settings, setVolume, setQuality, click, onSelect(team, character)}
 */
export function showMenu(root, app) {
  return new Promise((resolve) => {
    const choice = loadChoice();
    const cards = h('div', 'picks');
    const panel = h('div', 'screen menu');

    function drawCards() {
      cards.replaceChildren(...ROSTER[choice.humanTeam].map((p, i) => {
        const b = button('', 'pick', () => { choice.character = i; app.click(); refresh(); });
        b.append(h('b', '', String(p.number)), h('span', 'pick-name', p.name), h('span', 'pick-role', p.role), h('span', 'pick-note', p.note));
        b.setAttribute('aria-pressed', String(i === choice.character));
        return b;
      }));
    }
    function refresh() {
      const st = TEAM_STYLE[choice.humanTeam];
      panel.style.setProperty('--team', st.jersey);
      panel.style.setProperty('--dark', st.dark);
      for (const [i, b] of [...teams.children].entries()) b.setAttribute('aria-pressed', String(i === choice.humanTeam));
      drawCards();
      app.onSelect(choice.humanTeam, choice.character);
    }
    const teams = h('div', 'teams', ...TEAM_STYLE.map((st, t) => {
      const b = button('', 'team', () => { choice.humanTeam = t; app.click(); refresh(); });
      b.style.setProperty('--team', st.jersey);
      b.append(crestIcon(st, 34), h('span', '', st.full));
      return b;
    }));

    const start = button('開始比賽', 'primary', () => {
      app.click();
      saveChoice(choice);
      panel.remove();
      resolve({ ...choice });
    });
    panel.append(h('div', 'menu-col',
      h('h1', 'title', '青空排球', h('small', '', 'AOZORA VOLLEY')),
      row('隊伍', teams),
      cards,
      ...OPTIONS.map((o) => row(o.label, chips(o.items, choice[o.key], (v) => { choice[o.key] = v; app.click(); }))),
      start,
      h('details', 'more', h('summary', '', '設定'),
        row('畫質', chips(Object.entries(QUALITY).map(([k, q]) => [k, q.label]), app.settings.quality, (v) => { saveChoice(choice); app.setQuality(v); })),
        row('音量', volumeSlider(app))),
    ));
    root.append(panel);
    refresh();
  });
}

/** 比賽結束畫面 */
export function showResult(root, m, app) {
  return new Promise((resolve) => {
    const human = m.config.humanTeam;
    const won = human === null || m.winner === human;
    const st = TEAM_STYLE[m.winner];
    const table = h('table', 'result-table', h('tr', '', h('th'), ...m.score.history.map((_, i) => h('th', '', `第 ${i + 1} 局`)), h('th', '', '局數')));
    for (const t of [0, 1]) {
      const name = h('th', 'team-name', TEAM_STYLE[t].name);
      name.style.setProperty('--team', TEAM_STYLE[t].jersey);
      table.append(h('tr', '', name, ...m.score.history.map((s) => h('td', s[t] > s[1 - t] ? 'won' : '', String(s[t]))), h('td', t === m.winner ? 'won' : '', String(m.score.sets[t]))));
    }
    const done = (v) => { app.click(); panel.remove(); resolve(v); };
    const again = button('再來一場', 'primary', () => done('again'));
    const panel = h('div', `screen result ${won ? 'win' : 'lose'}`,
      h('div', 'result-card', crestIcon(st, 74), h('h2', '', human === null ? `${st.full} 獲勝` : won ? '勝利！' : '落敗…'), h('p', '', `${st.full} 拿下比賽`), table,
        h('div', 'buttons', again, button('回選單', 'ghost', () => done('menu')))));
    panel.style.setProperty('--team', st.jersey);
    panel.style.setProperty('--dark', st.dark);
    root.append(panel);
  });
}

/** 暫停畫面：回傳 'resume' 或 'menu'；再按一次 Esc 也是繼續 */
export function showPause(root, app) {
  return new Promise((resolve) => {
    const done = (v) => { window.removeEventListener('keydown', onKey); app.click(); panel.remove(); resolve(v); };
    const onKey = (e) => { if (e.code === 'Escape' && !e.repeat) done('resume'); };
    const resume = button('繼續', 'primary', () => done('resume'));
    const panel = h('div', 'screen pause', h('div', 'result-card', h('h2', '', '暫停'), row('音量', volumeSlider(app)),
      h('div', 'buttons', resume, button('回選單', 'ghost', () => done('menu')))));
    root.append(panel);
    // 延後掛上，避免觸發暫停的同一個 Esc 立刻又關掉
    setTimeout(() => window.addEventListener('keydown', onKey), 0);
  });
}
