// 精細角色：近距離才顯示的高面數版本，與一般版共用同一副骨架與動作
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heroSkin, heroPalette, heroCloth, heroHair, heroEye } from './hero-toon.js';
import { heroFaceTexture, irisTexture, jerseyTexture, shortsTexture } from './outfit.js';
import { uniform } from 'three/tsl';
import { toonHair, toonMaterial } from './toon.js';
import { DETAIL_LAYER } from './layers.js';
import { blendMood, gazeOffset, mergeMorphing, MORPHS } from './hero-logic.js';

const cache = new Map();

const asset = (p) => new URL(`../../assets/${p}`, import.meta.url).href;
const image = async (p) => { const im = new Image(); im.src = asset(p); await im.decode(); return im; };

// 穿自己衣服的角色（見 hero-art.js、hero-dmon.js）要另外讀的貼圖
const ART = { mione: ['face', 'mask', 'body', 'hair'], dmon: ['body', 'mask', 'normal', 'hair', 'eye'] };

/** 讀取 assets/models/hero_<id>.glb，只載入一次 */
export function loadHero(id) {
  if (!cache.has(id)) cache.set(id, load(id));
  return cache.get(id);
}
async function load(id) {
  const names = ART[id] ?? [];
  const [gltf, ...images] = await Promise.all([new GLTFLoader().loadAsync(asset(`models/hero_${id}.glb`)), ...names.map((n) => image(`textures/${id}_${n}.webp`))]);
  const hero = { id, parts: {} };
  gltf.scene.traverse((o) => { if (o.isSkinnedMesh) { hero.parts[o.material.name] = o.geometry; hero.skeleton ??= o.skeleton; } });
  if (names.length) hero.art = Object.fromEntries(names.map((n, i) => [n, images[i]]));
  return hero;
}

const FACE_BITS = ['Lid', 'Lash', 'Brow', 'Teeth', 'Tongue'];
// 表面性質：[皮膚, 光澤]
const SURFACE = { Lid: [1, 0.04], Arms: [1, 0.12], Legs: [1, 0.12], Nails: [0.6, 0.75], Shoe: [0, 0.2], ToeGuard: [0, 0.55], HeelGuard: [0, 0.55], Wave: [0, 0.6], Sole: [0, 0.35], Teeth: [0, 0.6], Tongue: [0.6, 0.5] };

/** 複製幾何（頂點資料共用），再加上這名球員的顏色：tone＝底色＋遮蔽、surf＝表面性質 */
export function paint(src, hex, name) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) if (k !== 'color') g.setAttribute(k, a);
  g.setIndex(src.index);
  if (src.morphAttributes.position) { g.morphAttributes.position = src.morphAttributes.position; g.morphTargetsRelative = true; }
  const n = src.attributes.position.count, info = src.attributes.color;
  const tone = new Uint8Array(n * 4), surf = new Uint8Array(n * 4);
  const c = new THREE.Color(hex), inner = new THREE.Color('#7d2730'), socket = new THREE.Color('#d9a08c');
  const [skin, gloss] = SURFACE[name] ?? [0, 0.1];
  for (let i = 0; i < n; i++) {
    const flag = info.getY(i);
    const k = flag > 0.9 ? inner : flag > 0.4 ? socket : c;
    tone.set([k.r * 255, k.g * 255, k.b * 255, info.getX(i) * 255].map(Math.round), i * 4);
    surf.set([skin * 255, gloss * 255, 0, 255], i * 4);
  }
  g.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
  return g;
}

/**
 * @param hero loadHero() 的結果
 * @param {{style, info, bones, skeleton, add, own, hair}} ctx hair 有給就改戴那一種髮型（player.glb 裡的）； add(geo, mat) 建立綁好骨架的網格；own(x) 登記要釋放的資源
 */
export function createHeroBody(hero, { style, info, bones, skeleton, add, own, hair = null }) {
  const P = { ...hero.parts };
  if (hair) { delete P.Hair; delete P.Tie; }
  const colors = {
    Lid: `#${new THREE.Color(info.skin).lerp(new THREE.Color('#c9826c'), 0.28).getHexString()}`, Lash: `#${new THREE.Color(info.hairColor).multiplyScalar(0.18).getHexString()}`, Brow: `#${new THREE.Color(info.hairColor).multiplyScalar(0.62).getHexString()}`,
    Teeth: '#fffaf5', Tongue: '#e2706c', Arms: info.skin, Legs: info.skin, Nails: '#f6b9a8', Collar: style.trim, Kneepad: style.pad, Socks: style.socks, SockBand: style.jersey,
    Shoe: style.shoe, ToeGuard: style.jersey, HeelGuard: style.jersey, Wave: style.accent, Eyestay: style.jersey, ShoeTongue: style.shoe, Sole: '#f7f7f4', Outsole: style.sole, Laces: '#fbfbf6', Tie: style.accent,
  };
  const gear = Object.keys(P).filter((k) => !['Head', 'Eyes', 'Jersey', 'Shorts', 'Hair', ...FACE_BITS].includes(k));
  const g = {};
  for (const k of Object.keys(P)) g[k] = own(paint(P[k], colors[k] ?? '#ffffff', k));
  const map = {
    face: own(heroFaceTexture(info)), iris: own(irisTexture(info)),
    jersey: own(jerseyTexture(style, info, true)), shorts: own(shortsTexture(style, info, true)),
  };
  const gaze = uniform(new THREE.Vector2());
  const palette = own(heroPalette());
  const head = add(g.Head, own(heroSkin(map.face)));
  const bits = add(own(mergeMorphing(mergeGeometries, FACE_BITS.map((k) => g[k]))), palette);
  const meshes = [
    head, bits,
    add(g.Eyes, own(heroEye(map.iris, gaze))),
    add(own(mergeGeometries(gear.map((k) => g[k]))), palette),
    add(g.Jersey, own(heroCloth(map.jersey, [108, 49]))),
    add(g.Shorts, own(heroCloth(map.shorts, [80, 39]))),
    ...(hair ? [add(hair.hair, own(toonHair(info.hairColor, info.hairTip))), ...(hair.tie ? [add(hair.tie, toonMaterial(style.accent))] : [])] : [add(g.Hair, own(heroHair(info.hairColor, info.hairTip)))]),
  ];
  for (const m of meshes) { m.layers.set(DETAIL_LAYER); m.visible = false; }

  const headIndex = skeleton.bones.indexOf(bones.Head);
  const toRest = skeleton.boneInverses[headIndex].clone().invert();
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), aim = new THREE.Vector2();
  const weights = MORPHS.map(() => 0);
  return {
    maps: Object.values(map),
    set visible(on) { for (const m of meshes) m.visible = on; },
    update(dt, time, mood, lookAt) {
      blendMood(weights, mood, dt);
      for (const m of [head, bits]) weights.forEach((w, i) => { m.morphTargetInfluences[i] = w; });
      aim.set(0, 0);
      if (lookAt) {
        v.copy(lookAt).applyMatrix4(m4.copy(bones.Head.matrixWorld).invert()).applyMatrix4(toRest);
        const o = gazeOffset(v);
        aim.set(o.x, o.y);
      }
      aim.x += Math.sin(time * 1.7) * 0.012; aim.y += Math.sin(time * 2.3 + 1) * 0.01; // 眼睛不會完全靜止
      gaze.value.lerp(aim, 1 - Math.exp(-dt * 20));
    },
  };
}
