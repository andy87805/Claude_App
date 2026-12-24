import { COURT_HALF_LEN, COURT_HALF_WID } from '../sim/constants.js';

/** 準星指到哪裡：對方場、自己場、場外 */
export function aimZone(aim, team) {
  if (Math.abs(aim.x) > COURT_HALF_LEN || Math.abs(aim.z) > COURT_HALF_WID) return 'out';
  return (aim.x < 0 ? 0 : 1) === team ? 'own' : 'opponent';
}
export const ZONE_COLOR = { opponent: '#ff6be0', own: '#5dff8f', out: '#ffffff' };
