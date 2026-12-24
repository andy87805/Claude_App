// 演員表：六名球員與裁判只建立一次，各場比賽與選單輪流使用，所以換場不會累積顯示記憶體
import { backdropCost, detailLimits } from './hero-logic.js';
import { ROSTER, TEAM_STYLE, REFEREE } from '../data/roster.js';
import { createCharacter } from './characters.js';

const STAND = { state: 'idle', stateTime: 0, onGround: true, vel: { x: 0, y: 0, z: 0 }, facing: 0, hitKind: null, hitTime: -1, serveCharge: 0 };

/** 不受模擬控制的人（板凳、選單、裁判）用的假球員狀態 */
export const prop = (team, x, y, z) => ({ ...STAND, team, pos: { x, y, z } });

/** @param heroes 精細模型 {id: loadHero() 的結果}；detail 為幾公尺內使用 */
export function createCast(scene, model, heroes = {}, detail = 0) {
  const members = ROSTER.map((list, t) => list.map((info) => {
    const c = createCharacter(model, { style: TEAM_STYLE[t], info, hero: heroes[info.hero] });
    scene.add(c.root);
    c.root.visible = false;
    return c;
  }));
  const referee = createCharacter(model, REFEREE);
  scene.add(referee.root);
  return {
    members, referee,
    find: (p) => members[p.team][ROSTER[p.team].findIndex((r) => r.number === p.number)],
    all: members.flat(),
    setScale(k) { for (const c of [...members.flat(), referee]) c.setScale(k); },
    /** 每幀呼叫：近的人換精細模型，遠處的人省掉描邊與倒影 */
    updateReflections(camera) {
      const all = [...members.flat(), referee], far = all.map((c) => c.root.position.distanceTo(camera.position));
      const heroes = all.map((c, i) => i).filter((i) => all[i].hasDetail && all[i].root.visible);
      const limits = detailLimits(heroes.map((i) => far[i]), detail);
      for (const [i, c] of all.entries()) {
        const d = far[i], h = heroes.indexOf(i);
        const cost = backdropCost(d, Math.abs(c.root.position.z) > 6);
        c.setDistance(d, h < 0 ? 0 : limits[h], cost.outline);
        c.setReflected(c.root.visible && cost.reflect);
      }
    },
  };
}
