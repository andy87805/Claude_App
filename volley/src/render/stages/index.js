// 場地：依名稱組出背景、球網與觀眾，可以隨時換
import * as THREE from 'three';
import { validStage } from '../../data/stages.js';
import { buildNet } from './net.js';
import { setCourtLines } from './kit.js';
import { FULL_COURT } from '../../sim/constants.js';
import { buildArenaStage } from './arena.js';
import { buildGymStage } from './gym.js';
import { buildParkStage, buildBeachStage } from './outdoor.js';
import { buildSkyStage, buildMoonStage, buildVoidStage } from './fantasy.js';

const BUILD = {
  arena: buildArenaStage, gym: buildGymStage, gymBlue: (q) => buildGymStage(q, 'blue'), gymGreen: (q) => buildGymStage(q, 'green'), gymGold: (q) => buildGymStage(q, 'gold'), park: buildParkStage, beach: buildBeachStage,
  sky: buildSkyStage, moon: buildMoonStage, void: () => buildVoidStage(false), night: () => buildVoidStage(true),
};

export function createStage(scene, quality) {
  let now = null, id = null, net = null, festive = true, court = FULL_COURT;
  const discard = (root) => {
    root?.removeFromParent();
    root?.traverse((o) => {
      o.geometry?.dispose();
      if (o.isMesh && o.name !== 'outline') o.material.dispose(); // 描邊材質是共用的
      if (o.isInstancedMesh) o.dispose();
    });
  };
  const putNet = () => { net = buildNet(now.net, court.wid); now.root.add(net.group); };
  return {
    get id() { return id; },
    /** 給音效用：有沒有觀眾、是不是室內 */
    get room() { return { crowd: festive && !!now.crowd && now.festive.length > 0, indoor: id === 'arena' || id.startsWith('gym') }; },
    /** 拍大頭照時先藏起來 */
    show(on) { now.root.visible = on; },
    /** 換場地。@returns 有沒有真的換（換了要重新預熱著色器） */
    set(next) {
      next = validStage(next);
      if (next === id) return false;
      discard(now?.root);
      id = next;
      now = BUILD[id](quality);
      putNet();
      scene.background = new THREE.Color(now.background);
      scene.add(now.root);
      this.setFestive(festive);
      return true;
    },
    /** 換成這種模式的場地大小：地上的線和球網 */
    setCourt(next) {
      if (next.wid === court.wid) return;
      court = next;
      setCourtLines(court);
      discard(net.group);
      putNet();
    },
    /** 比賽才有滿場觀眾和彩帶；自由練習時空蕩蕩的 */
    setFestive(on) { festive = on; for (const o of now.festive) o.visible = on; },
    net: { hit: (z, k) => net.hit(z, k) },
    crowd: { cheer: (team, seconds) => now.crowd?.cheer(team, seconds) },
    /** 載入時要看得見的東西（平常可能藏著） */
    get hidden() { return now.festive; },
    update(dt) { net.update(dt); now.crowd?.update(dt); },
  };
}
