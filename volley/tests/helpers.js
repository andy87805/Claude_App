// 測試共用：照腳本操作發球
import { emptyCommand } from '../src/sim/player.js';

export const cmd = (over = {}) => ({ ...emptyCommand(), ...over });

/** 低手發球：短按拋球（拋在自己身邊），球掉下來時打到 aim。不是發球的階段回傳空物件 */
export function underhand(m, aim) {
  const s = m.players.find((p) => p.id === m.serverId);
  if (m.phase === 'serving') return { [s.id]: cmd({ hitHeld: s.serveCharge < 0.3, aim: { x: s.pos.x, z: s.pos.z } }) };
  if (m.phase === 'toss') return { [s.id]: cmd({ hitHeld: m.ball.vel.y < 0, aim }) };
  return {};
}
