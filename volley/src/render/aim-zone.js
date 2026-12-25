import { FULL_COURT } from '../sim/constants.js';

/** 準星指到哪裡：對方場、自己場、場外 */
export function aimZone(aim, team, court = FULL_COURT) {
  if (Math.abs(aim.x) > court.len || Math.abs(aim.z) > court.wid) return 'out';
  return (aim.x < 0 ? 0 : 1) === team ? 'own' : 'opponent';
}
export const ZONE_COLOR = { opponent: '#ee6cc0', own: '#7df58c', out: '#ffffff' };
