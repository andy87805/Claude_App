// 球員外觀：把模型、貼圖、動畫組成一個角色
import * as THREE from 'three';
import { TEAM_STYLE } from '../data/roster.js';
import { loadPlayerModel, cloneSkeleton, toned } from './player-model.js';
import { createAnimator } from './animator.js';
import { toonTextured, toonPalette, toonHair, outlineMaterial, touchMaterial, tintMaterial } from './toon.js';
import { HOME } from '../data/sides.js';
import { createHeroBody } from './hero.js';
import { createArtLook } from './hero-art.js';
import { createDmonLook } from './hero-dmon.js';
import { nearDetail } from './hero-logic.js';
import { SHADOW_LAYER, DETAIL_LAYER, REFLECT_LAYER } from './layers.js';
import { faceTexture, jerseyTexture, shortsTexture, MOODS } from './outfit.js';

export { TEAM_STYLE };
export { loadPlayerModel };

const SHADOW_MATERIAL = new THREE.MeshBasicNodeMaterial();

const TAIL_OF = { pony: ['Pony'], side: ['Side'], twin: ['TwinL', 'TwinR'], wave: ['LooseB', 'LooseL', 'LooseR', 'LockL', 'LockR'], dmon: ['LooseB', 'LooseL', 'LooseR', 'LockL', 'LockR'] };
const LOOKS = { mione: createArtLook, dmon: createDmonLook }; // 穿自己衣服的角色

/**
 * @param model loadPlayerModel() 的結果
 * @param {{style, info, hero}} opts style 為隊伍配色、info 為球員資料（src/data/roster.js）、hero 為 loadHero() 的結果（可省略）
 */
export function createCharacter(model, { style, info, hero = null }) {
  const root = new THREE.Group();
  root.name = info.name;
  const { root: hips, skeleton, bones } = cloneSkeleton(hero?.art ? hero.skeleton : model.skeleton); // 穿自己衣服的角色有自己的身材，骨頭名稱與方向相同
  root.add(hips);
  const size = info.height * 1.03;
  root.scale.setScalar(size);
  const owned = []; // 這個角色專屬、dispose 時要釋放的資源
  const own = (x) => { owned.push(x); return x; };
  const solid = []; // 會出現在地板倒影裡的網格
  const add = (geo, mat) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(skeleton, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.8); // 含起跳與魚躍的範圍，不必每幀重算
    root.add(m);
    return m;
  };
  const ctx = { style, info, bones, skeleton, add, own };
  const look = hero?.art ? LOOKS[hero.id](hero, ctx) : createPlainLook(model, ctx, hero);
  const { outline, fine } = look;
  solid.push(...look.solid);
  outline.layers.set(DETAIL_LAYER);
  const halo = add(outline.geometry, own(touchMaterial(HOME.color))); // 最後碰到球的人才亮
  halo.layers.set(DETAIL_LAYER);
  halo.visible = false;
  const tint = add(outline.geometry, own(tintMaterial()));
  tint.layers.set(DETAIL_LAYER);
  tint.renderOrder = 2;
  tint.visible = false;
  let near = false;
  // 影子用低面數替身，只有燈光的攝影機看得到
  const shadow = add(look.shadow, SHADOW_MATERIAL);
  shadow.castShadow = true;
  shadow.layers.set(SHADOW_LAYER);

  const seed = info.number;
  const anim = createAnimator(root, bones, model.clips, seed, look.girth);
  for (const t of TAIL_OF[info.hair] ?? []) anim.addTail(t);
  let blink = 1 + (seed % 5) * 0.7;

  return {
    root, bones, faceMaps: [...(look.maps ?? []), ...(fine?.maps ?? [])], animator: anim,
    hasDetail: !!fine,
    get near() { return near; },
    /** 比賽裡的人比選單小（CHAR_SCALE），頭髮的彈簧與腳步要跟著換算 */
    setScale(k) { root.scale.setScalar(size * k); anim.scale = k; },
    /** 依鏡頭距離切換精細模型；limit 公尺內使用 */
    setDistance(d, limit, lined = true) {
      outline.visible = lined;
      if (!fine) return;
      near = nearDetail(d, near, limit);
      fine.visible = near;
      outline.visible = lined && !near;
    },
    /** @param c 顏色，null 為不亮 */
    setTouch(c) { halo.visible = !!c; if (c) halo.material.tone.value.set(c); },
    halo, tint,
    /** 身上蓋一層顏色；k 為 0 就不畫 */
    setTint(c, k) { tint.visible = k > 0.01; if (tint.visible) { tint.material.tone.value.set(c); tint.material.strength.value = k; } },
    /** 遠處的人不必畫進地板倒影 */
    setReflected(on) { for (const m of solid) { m.visible = on || !near; m.layers.set(on ? (near ? REFLECT_LAYER : 0) : DETAIL_LAYER); } },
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
      look.setMood?.(mood);
      if (near || hero?.art) fine.update(dt, time, mood, extra.lookAt);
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

/** 一般球員：共用的身體與球衣，臉是畫在貼圖上的表情 */
function createPlainLook(model, ctx, hero) {
  const { style, info, add, own } = ctx;
  const parts = model.styles[info.hair];
  const colors = {
    Head: info.skin, Arms: info.skin, Legs: info.skin, Face: info.skin, Collar: style.trim, Kneepad: style.pad, Socks: style.socks,
    Shoe: style.shoe, Sole: style.sole, Jersey: style.jersey, Shorts: style.shorts, Hair: info.hairColor, Tie: style.accent,
  };
  const maps = MOODS.map((m) => own(faceTexture(info, m)));
  const faceMat = own(toonTextured(maps[MOODS.indexOf('normal')], { edge: -0.5, rim: 0.2 }));
  const face = add(model.face, faceMat);
  const solid = [
    face,
    add(own(toned(parts.flat, colors)), toonPalette()),
    add(model.jersey, own(toonTextured(own(jerseyTexture(style, info))))),
    add(model.shorts, own(toonTextured(own(shortsTexture(style, info))))),
    add(parts.hair, own(toonHair(info.hairColor, info.hairTip))),
  ];
  return {
    solid, maps, shadow: parts.shadow,
    outline: add(own(toned(parts.shell, colors)), outlineMaterial(0.0036, true)),
    fine: hero && createHeroBody(hero, { ...ctx, hair: info.hero ? null : parts }),
    setMood(mood) { faceMat.userData.map.value = maps[MOODS.indexOf(mood)]; },
  };
}
