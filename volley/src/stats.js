// 自己的生涯紀錄（個人檔案頁），存在瀏覽器
const KEY = 'aozora-volley:stats';
export const STAT_KEYS = ['matches', 'wins', 'losses', 'points', 'spikes', 'blocks', 'receives', 'sets', 'aces', 'jumps', 'seconds'];
export const emptyStats = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));

export function loadStats() {
  const out = emptyStats();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const k of STAT_KEYS) if (Number.isFinite(raw[k]) && raw[k] >= 0) out[k] = raw[k];
  } catch { /* 壞掉就從零開始 */ }
  return out;
}
export function saveStats(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 存不了就算了 */ }
}

/** 比賽事件 → 累加（就地修改）。scorer 為這一分算在誰頭上 */
export function countEvent(s, e, me, scorer) {
  if (e.type === 'hit' && e.playerId === me.id) {
    if (e.kind === 'spike') s.spikes++; else if (e.kind === 'block') s.blocks++; else if (e.kind === 'receive') s.receives++; else if (e.kind === 'set') s.sets++;
  }
  if (e.type === 'point' && scorer?.id === me.id && scorer.tag !== 'error') { s.points++; if (scorer.tag === 'ace') s.aces++; }
  if (e.type === 'match-end') { s.matches++; if (e.winner === me.team) s.wins++; else s.losses++; }
}
