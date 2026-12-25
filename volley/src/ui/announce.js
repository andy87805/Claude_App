// 比賽事件 → 畫面上要喊什麼（純函式）。回傳的是 text.js 的代號
import { COURT_HALF_LEN, COURT_HALF_WID, BALL_RADIUS } from '../sim/constants.js';
import { setTarget, setsToWin } from '../sim/rules.js';

/**
 * 這一分算在誰頭上：自己打進的算得分者，對手自己失誤的就標出失誤的人
 * @returns {{id, tag: 'spike'|'ace'|'block'|'point'|'error'}}
 */
export function creditPoint(m, { team, serverId }) {
  const last = m.lastHit, attack = m.lastAttack;
  const tag = { spike: 'spike', serve: 'ace', block: 'block' };
  if (last?.team === team) return { id: last.id, tag: tag[last.kind] ?? 'point' };
  // 對手第一下沒接好：算攻擊的人得分
  if (last && attack?.team === team && m.rally.touches <= 1 && last.kind !== 'serve' && last.kind !== 'spike') return { id: attack.id, tag: tag[attack.kind] ?? 'point' };
  return { id: last?.id ?? serverId, tag: 'error' };
}

/** 球是不是壓在線上（界內但碰到邊線或底線） */
export function onLine(x, z) {
  const dx = Math.abs(Math.abs(x) - COURT_HALF_LEN), dz = Math.abs(Math.abs(z) - COURT_HALF_WID);
  return Math.abs(x) <= COURT_HALF_LEN + BALL_RADIUS && Math.abs(z) <= COURT_HALF_WID + BALL_RADIUS && Math.min(dx, dz) <= BALL_RADIUS;
}

/** 現在是不是局點或賽末點。@returns {{team, kind:'set'|'match'}|null} */
export function scoreSituation(score) {
  const lead = score.points[0] > score.points[1] ? 0 : 1;
  const hi = score.points[lead], lo = score.points[1 - lead];
  if (hi < setTarget(score) - 1 || hi - lo < 1) return null;
  return { team: lead, kind: score.sets[lead] === setsToWin(score) - 1 ? 'match' : 'set' };
}

/** 犯規名稱（界內、界外另外標在落點上） */
export const faultText = (reason) => (reason === 'in' || reason === 'out' ? null : reason);
