// 比賽事件 → 畫面公告文字（純函式）
import { TEAM_STYLE } from '../data/roster.js';

const REASON = {
  in: '落地得分', out: '對手擊球出界', 'under-net': '對手的球從網下穿過', 'foot-fault': '對手發球踩線', 'serve-drop': '對手拋球後沒打到', antenna: '對手的球從標誌桿外過網',
  'double-contact': '對手連擊', 'four-hits': '對手四次擊球', 'serve-touch': '對手發球未過網就觸球',
};

/** @returns {{title, sub, team, kind}|null} */
export function announce(e, m) {
  if (e.type === 'point') return { kind: 'point', team: e.team, title: `${TEAM_STYLE[e.team].name} 得分`, sub: REASON[e.reason] ?? '' };
  if (e.type === 'set-end') {
    const n = m.score.history.length;
    const [a, b] = m.score.history[n - 1];
    return { kind: 'set', team: e.winner, title: `第 ${n} 局結束`, sub: `${TEAM_STYLE[0].name} ${a} – ${b} ${TEAM_STYLE[1].name}　局數 ${m.score.sets[0]} : ${m.score.sets[1]}` };
  }
  if (e.type === 'match-end') return { kind: 'match', team: e.winner, title: `${TEAM_STYLE[e.winner].full} 獲勝`, sub: `局數 ${m.score.sets[0]} : ${m.score.sets[1]}` };
  return null;
}

/** 現在是不是局點或賽末點。@returns {{team, kind:'set'|'match'}|null} */
export function scoreSituation(score) {
  const std = score.format === 'standard';
  const target = std && score.setIndex < 2 ? 25 : 15;
  const lead = score.points[0] > score.points[1] ? 0 : 1;
  const hi = score.points[lead], lo = score.points[1 - lead];
  if (hi < target - 1 || hi - lo < 1) return null;
  return { team: lead, kind: !std || score.sets[lead] === 1 ? 'match' : 'set' };
}
