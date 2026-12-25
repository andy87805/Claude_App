// 排球規則：觸球次數、犯規、落地判定、計分
import { isIn } from './ball.js';
import { FULL_COURT } from './constants.js';

export function createRally(servingTeam) {
  return { possession: servingTeam, touches: 0, lastToucherId: null, lastTeam: servingTeam, serveInFlight: false };
}

// 登記一次觸球。攔網不算次數，也不算連續觸球的「上一個人」。
export function registerTouch(rally, player, kind) {
  // 發球要先過網；過網前發球方任何人再碰到就是發球失誤
  if (kind === 'serve') rally.serveInFlight = true;
  else if (rally.serveInFlight && player.team === rally.lastTeam) return { fault: 'serve-touch' };
  else rally.serveInFlight = false;
  if (player.team !== rally.possession) {
    // 球還在對面就碰到（例如攔網後落回自己這邊前），換成自己這邊持球
    rally.possession = player.team;
    rally.touches = 0;
    rally.lastToucherId = null;
  }
  rally.lastTeam = player.team;
  if (kind === 'block') {
    rally.lastToucherId = null;
    return { fault: null };
  }
  if (kind !== 'serve' && rally.lastToucherId === player.id) return { fault: 'double-contact' };
  rally.touches += 1;
  rally.lastToucherId = player.id;
  if (rally.touches > 3) return { fault: 'four-hits' };
  return { fault: null };
}

// 球過網：從標誌桿外過去算犯規；否則換對面持球、次數歸零
export function registerNetCross(rally, z, toTeam, court = FULL_COURT) {
  rally.serveInFlight = false;
  if (Math.abs(z) > court.wid) return { fault: 'antenna' };
  rally.possession = toTeam;
  rally.touches = 0;
  rally.lastToucherId = null;
  return { fault: null };
}

// 球落地：界內 → 落在哪一邊、對面得分；界外 → 最後觸球隊伍的對手得分
export function judgeLanding(rally, x, z, court = FULL_COURT) {
  if (isIn(x, z, court)) return { winner: x < 0 ? 1 : 0, reason: 'in' };
  return { winner: 1 - rally.lastTeam, reason: 'out' };
}

export function faultWinner(rally, faultingTeam) {
  return 1 - faultingTeam;
}

export function createScore(format) {
  return { points: [0, 0], sets: [0, 0], setIndex: 0, format, history: [] };
}

/** 一局打到幾分：快速一局 7 分，標準每局 14 分 */
export const setTarget = (score) => (score.format === 'standard' ? 14 : 7);

export const setsToWin = (score) => (score.format === 'standard' ? 2 : 1);

// 加一分。局結束時分數歸零、局數 +1。
export function awardPoint(score, team) {
  score.points[team] += 1;
  const [a, b] = score.points;
  const target = setTarget(score);
  const lead = Math.abs(a - b);
  if (Math.max(a, b) >= target && lead >= 2) {
    const winner = a > b ? 0 : 1;
    score.sets[winner] += 1;
    score.history.push([a, b]);
    score.points = [0, 0];
    score.setIndex += 1;
    const matchWon = score.sets[winner] >= setsToWin(score) ? winner : null;
    return { setWon: winner, matchWon };
  }
  return { setWon: null, matchWon: null };
}
