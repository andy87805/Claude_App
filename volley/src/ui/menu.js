// 標題選單、結算畫面、暫停畫面
import { TEAM_STYLE } from '../render/characters.js';

const STORE_KEY = 'aozora-volley:menu';
export const DEFAULT_CONFIG = { mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: 0 };

const OPTIONS = [
  { key: 'mode', label: '模式', items: [['1v1', '1v1'], ['2v2', '2v2'], ['3v3', '3v3']] },
  { key: 'difficulty', label: '難度', items: [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']] },
  { key: 'format', label: '賽制', items: [['quick', '快速（一局 15 分）'], ['standard', '標準（25 分三戰兩勝）']] },
  { key: 'humanTeam', label: '隊伍', items: [[0, TEAM_STYLE[0].name], [1, TEAM_STYLE[1].name]] },
];

export function loadChoice() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    const out = { ...DEFAULT_CONFIG };
    for (const o of OPTIONS) {
      if (o.items.some(([v]) => v === saved[o.key])) out[o.key] = saved[o.key];
    }
    return out;
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveChoice(c) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(c)); } catch { /* 無痕模式等情況存不了就算了 */ }
}

function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(text, cls, onClick) {
  const b = h('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** 顯示標題選單，按「開始比賽」後回傳 MatchConfig */
export function showMenu(root) {
  return new Promise((resolve) => {
    const choice = loadChoice();
    const panel = h('div', 'screen menu');
    const title = h('h1', 'menu-title');
    title.append(h('span', 'menu-title-main', '青空排球'), h('span', 'menu-title-sub', 'AOZORA VOLLEY'));
    panel.append(title);
    const form = h('div', 'menu-form');
    for (const o of OPTIONS) {
      const row = h('div', 'menu-row');
      row.append(h('span', 'menu-label', o.label));
      const group = h('div', 'menu-choices');
      for (const [value, label] of o.items) {
        const b = button(label, 'chip', () => {
          choice[o.key] = value;
          for (const c of group.children) c.classList.toggle('on', c === b);
        });
        if (choice[o.key] === value) b.classList.add('on');
        if (o.key === 'humanTeam') b.style.setProperty('--team', TEAM_STYLE[value].jersey);
        group.append(b);
      }
      row.append(group);
      form.append(row);
    }
    panel.append(form);
    panel.append(button('開始比賽', 'big-btn', () => {
      saveChoice(choice);
      panel.remove();
      resolve({ ...choice });
    }));
    panel.append(h('p', 'menu-foot', 'WASD 移動・滑鼠瞄準・左鍵擊球（按住蓄力發球）・空白鍵起跳・右鍵魚躍・Shift 衝刺・Esc 暫停'));
    root.append(panel);
  });
}

/** 比賽結束畫面 */
export function showResult(root, m) {
  return new Promise((resolve) => {
    const panel = h('div', 'screen result');
    const human = m.config.humanTeam;
    const winName = TEAM_STYLE[m.winner].name;
    const headline = human === null ? `${winName} 獲勝` : m.winner === human ? '勝利！' : '落敗…';
    panel.append(h('h2', `result-head ${human === null || m.winner === human ? 'win' : 'lose'}`, headline));
    panel.append(h('p', 'result-sub', `${winName} 拿下比賽　局數 ${m.score.sets[0]} : ${m.score.sets[1]}`));
    const table = h('table', 'result-table');
    const head = h('tr');
    head.append(h('th', '', ''));
    m.score.history.forEach((_, i) => head.append(h('th', '', `第 ${i + 1} 局`)));
    table.append(head);
    for (const t of [0, 1]) {
      const row = h('tr');
      const name = h('th', 'team-name', TEAM_STYLE[t].name);
      name.style.setProperty('--team', TEAM_STYLE[t].jersey);
      row.append(name);
      for (const set of m.score.history) {
        const td = h('td', set[t] > set[1 - t] ? 'won' : '', String(set[t]));
        row.append(td);
      }
      table.append(row);
    }
    panel.append(table);
    const buttons = h('div', 'result-buttons');
    buttons.append(
      button('再來一場', 'big-btn', () => { panel.remove(); resolve('again'); }),
      button('回選單', 'big-btn ghost', () => { panel.remove(); resolve('menu'); }),
    );
    panel.append(buttons);
    root.append(panel);
  });
}

/** 暫停畫面：回傳 'resume' 或 'menu'；再按一次 Esc 也是繼續 */
export function showPause(root) {
  return new Promise((resolve) => {
    const panel = h('div', 'screen pause');
    panel.append(h('h2', 'pause-head', '暫停'));
    const done = (v) => { window.removeEventListener('keydown', onKey); panel.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') done('resume'); };
    const buttons = h('div', 'result-buttons');
    buttons.append(button('繼續', 'big-btn', () => done('resume')), button('回選單', 'big-btn ghost', () => done('menu')));
    panel.append(buttons);
    root.append(panel);
    // 延後掛上，避免觸發暫停的同一個 Esc 立刻又關掉
    setTimeout(() => window.addEventListener('keydown', onKey), 0);
  });
}
