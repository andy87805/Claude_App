// 演員表：六名球員與裁判只建立一次，各場比賽與選單輪流使用，所以換場不會累積顯示記憶體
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
    /** 每幀呼叫：近的人換精細模型，離鏡頭 13 公尺內的人才進倒影 */
    updateReflections(camera) {
      for (const c of [...members.flat(), referee]) {
        const d = c.root.position.distanceTo(camera.position);
        c.setDistance(d, detail);
        c.setReflected(c.root.visible && d < 13);
      }
    },
  };
}
