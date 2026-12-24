// 由比賽狀態推出每個球員的姿勢提示（純函式）
/**
 * @param landing predictLanding() 的結果或 null
 * @returns {{anticipate?, attacking?, blocking?, ready?, mood?}}
 */
export function poseCue(m, p, landing, { pointTeam = null } = {}) {
  if (m.phase === 'point-pause' || m.phase === 'match-over') {
    if (pointTeam === null) return {};
    return { mood: p.team === pointTeam ? 'cheer' : 'sad' };
  }
  if (m.phase === 'toss' && p.id === m.serverId) return p.onGround ? {} : { attacking: true };
  if (m.phase !== 'rally') return { ready: true };
  const mine = m.rally.possession === p.team;
  if (!p.onGround) {
    if (mine) return { attacking: true };
    return {};
  }
  const cue = { ready: true };
  if (landing && landing.t < 0.7 && m.rally.lastToucherId !== p.id && Math.sign(landing.x) === (p.team === 0 ? -1 : 1)) {
    const d = (q) => Math.hypot(q.pos.x - landing.x, q.pos.z - landing.z);
    const nearest = m.players.every((q) => q === p || q.team !== p.team || d(q) >= d(p));
    if (nearest && d(p) < 1.2) cue.anticipate = mine && m.rally.touches === 1 ? 'set' : 'receive';
  }
  return cue;
}
