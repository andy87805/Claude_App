// 球員外觀：把模型、貼圖、動畫組成一個角色
import * as THREE from 'three';
import { TEAM_STYLE } from '../data/roster.js';
import { loadPlayerModel, cloneSkeleton, toned } from './player-model.js';
import { createAnimator } from './animator.js';
import { toonTextured, toonPalette, toonHair, outlineMaterial } from './toon.js';
import { faceTexture, jerseyTexture, shortsTexture, MOODS } from './outfit.js';

export { TEAM_STYLE };
export { loadPlayerModel };

const TAIL_OF = { pony: ['Pony'], side: ['Side'], twin: ['TwinL', 'TwinR'] };

/**
 * @param model loadPlayerModel() 的結果
 * @param {{style, info}} opts style 為隊伍配色、info 為球員資料（src/data/roster.js）
 */
export function createCharacter(model, { style, info }) {
  const root = new THREE.Group();
  root.name = info.name;
  const { root: hips, skeleton, bones } = cloneSkeleton(model.skeleton);
  root.add(hips);
  root.scale.setScalar(info.height * 1.03);
  const parts = model.styles[info.hair];
  const colors = {
    Head: info.skin, Arms: info.skin, Legs: info.skin, Face: info.skin, Collar: style.trim, Kneepad: style.pad, Socks: style.socks,
    Shoe: style.shoe, Sole: style.sole, Jersey: style.jersey, Shorts: style.shorts, Hair: info.hairColor, Tie: style.accent,
  };
  const owned = []; // 這個角色專屬、dispose 時要釋放的資源
  const own = (x) => { owned.push(x); return x; };
  const faces = Object.fromEntries(MOODS.map((m) => [m, own(toonTextured(own(faceTexture(info, m)), { edge: -0.18, rim: 0.25 }))]));
  const add = (geo, mat) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  add(own(toned(parts.flat, colors)), toonPalette());
  const face = add(model.face, faces.normal);
  add(model.jersey, own(toonTextured(own(jerseyTexture(style, info)))));
  add(model.shorts, own(toonTextured(own(shortsTexture(style, info)))));
  add(parts.hair, own(toonHair(info.hairColor, info.hairTip)));
  const shell = add(own(toned(parts.shell, colors)), outlineMaterial(0.0036, true));
  shell.castShadow = true; // 影子只畫這一個合併過的網格

  const seed = info.number;
  const anim = createAnimator(root, bones, model.clips, seed);
  for (const t of TAIL_OF[info.hair] ?? []) anim.addTail(t);
  let blink = 1 + (seed % 5) * 0.7;

  return {
    root, bones, face, animator: anim,
    /**
     * @param p 模擬裡的球員（pos 可換成插值後的位置）
     * @param extra {serving, lookAt, contact, attacking, blocking, anticipate, ready, mood, yaw}
     */
    update(p, dt, time, extra = {}) {
      root.position.set(p.pos.x, p.pos.y, p.pos.z);
      anim.update(p, dt, time, extra);
      blink -= dt;
      if (blink < -0.12) blink = 1.6 + ((seed * 7 + Math.floor(time * 3)) % 9) * 0.35;
      let mood = extra.mood === 'cheer' ? 'happy' : extra.mood === 'sad' ? 'sad' : extra.attacking || extra.anticipate || p.state === 'dive' ? 'focus' : 'normal';
      if (blink < 0 && mood !== 'happy') mood = 'blink';
      face.material = faces[mood];
    },
    dispose() {
      anim.dispose();
      root.removeFromParent();
      skeleton.dispose();
      for (const o of owned) o.dispose();
      owned.length = 0;
    },
  };
}
