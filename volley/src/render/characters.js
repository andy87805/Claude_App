// 球員外觀：把模型、貼圖、動畫組成一個角色
import * as THREE from 'three';
import { TEAM_STYLE } from '../data/roster.js';
import { loadPlayerModel, cloneSkeleton, toned } from './player-model.js';
import { createAnimator } from './animator.js';
import { toonTextured, toonPalette, toonHair, outlineMaterial } from './toon.js';
import { SHADOW_LAYER, DETAIL_LAYER } from './layers.js';
import { faceTexture, jerseyTexture, shortsTexture, MOODS } from './outfit.js';

export { TEAM_STYLE };
export { loadPlayerModel };

const SHADOW_MATERIAL = new THREE.MeshBasicNodeMaterial();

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
  const faceMaps = MOODS.map((m) => own(faceTexture(info, m)));
  const faces = Object.fromEntries(MOODS.map((m, i) => [m, own(toonTextured(faceMaps[i], { edge: -0.5, rim: 0.2 }))]));
  const solid = []; // 會出現在地板倒影裡的網格
  const add = (geo, mat) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(skeleton, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.8); // 含起跳與魚躍的範圍，不必每幀重算
    root.add(m);
    return m;
  };
  const face = add(model.face, faces.normal);
  solid.push(
    face,
    add(own(toned(parts.flat, colors)), toonPalette()),
    add(model.jersey, own(toonTextured(own(jerseyTexture(style, info))))),
    add(model.shorts, own(toonTextured(own(shortsTexture(style, info))))),
    add(parts.hair, own(toonHair(info.hairColor, info.hairTip))),
  );
  add(own(toned(parts.shell, colors)), outlineMaterial(0.0036, true)).layers.set(DETAIL_LAYER);
  // 影子用低面數替身，只有燈光的攝影機看得到
  const shadow = add(parts.shadow, SHADOW_MATERIAL);
  shadow.castShadow = true;
  shadow.layers.set(SHADOW_LAYER);

  const seed = info.number;
  const anim = createAnimator(root, bones, model.clips, seed);
  for (const t of TAIL_OF[info.hair] ?? []) anim.addTail(t);
  let blink = 1 + (seed % 5) * 0.7;

  return {
    root, bones, face, faceMaps, animator: anim,
    /** 遠處的人不必畫進地板倒影 */
    setReflected(on) { for (const m of solid) m.layers.set(on ? 0 : DETAIL_LAYER); },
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
