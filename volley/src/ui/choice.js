// 選單的選擇：選項、預設值、存檔（純資料，不碰畫面）
import { ROSTER } from '../data/roster.js';

const STORE_KEY = 'aozora-volley:menu';
export const DEFAULT_CONFIG = { mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: 0, character: 0 };

export const OPTIONS = [
  { key: 'mode', label: '人數', items: [['1v1', '1 對 1'], ['2v2', '2 對 2'], ['3v3', '3 對 3']] },
  { key: 'difficulty', label: '難度', items: [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']] },
  { key: 'format', label: '賽制', items: [['quick', '快速 15 分一局'], ['standard', '標準 25 分三戰兩勝']] },
];
const VALID = { ...Object.fromEntries(OPTIONS.map((o) => [o.key, o.items.map(([v]) => v)])), humanTeam: [0, 1] };

/** 兩隊人數不同：這一隊沒有這個順位就改選第一位 */
export const validCharacter = (team, i) => (ROSTER[team][i] ? i : 0);

export function loadChoice() {
  const out = { ...DEFAULT_CONFIG };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    for (const k in VALID) if (VALID[k].includes(saved[k])) out[k] = saved[k];
    out.character = validCharacter(out.humanTeam, saved.character);
  } catch { /* 存檔壞了就用預設 */ }
  return out;
}

export function saveChoice(c) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(c)); } catch { /* 無痕模式等情況存不了就算了 */ }
}
