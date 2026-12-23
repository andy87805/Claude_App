// 手繪五官的精細角色（汐暮 澪音）：平塗卡通上色＋描邊，臉用主圖的眼睛、眉毛和嘴，虹膜跟著球移動
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, color, float, fract, floor, mix, normalView, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { toonShade, toonTextured, toonPalette, outlineMaterial } from './toon.js';
import { paint } from './hero.js';
import { jerseyTexture, shortsTexture, MOODS } from './outfit.js';
import { gazeOffset } from './hero-logic.js';
import { DETAIL_LAYER } from './layers.js';

const flat = (node) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(node, 1); return m; };

function imageTexture(img, space) {
  const t = new THREE.Texture(img);
  t.colorSpace = space; t.flipY = false; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** 臉：底層 → 虹膜（限制在眼白裡）→ 睫毛與眉毛；mood 是第幾格，gaze 是虹膜位移（貼圖座標） */
function artFace(face, mask, skin, mood, gaze) {
  const info = attribute('color', 'vec4'), p = uv();
  const inside = step(0.004, p.x).mul(step(p.x, 0.996)).mul(step(0.004, p.y)).mul(step(p.y, 0.996)).mul(info.g);
  const cell = (q, row) => vec2(q.x.clamp(0.004, 0.996).add(row === 3 ? float(0) : mood).div(MOODS.length), q.y.clamp(0.004, 0.996).add(row).div(4));
  const at = (q) => vec2(q.x.clamp(0.004, 0.996).add(mood).div(MOODS.length), q.y.clamp(0.004, 0.996));
  const m = texture(mask, at(p)), look = p.sub(gaze);
  let col = texture(face, cell(p, 0)).rgb;
  col = mix(col, texture(face, cell(look, 3)).rgb, texture(mask, at(look)).b.mul(m.g));
  col = mix(col, texture(face, cell(p, 1)).rgb, m.r);
  col = mix(color(skin), col, inside);
  // 瀏海落在額頭的影子
  const drawn = m.r.max(m.g).mul(inside); // 眼睛和眉毛不跟著變暗
  col = col.mul(mix(vec3(0.97, 0.80, 0.76), vec3(1), smoothstep(0.35, 0.6, info.r).max(drawn)));
  return flat(toonShade(col, { edge: -0.42, soft: 0.06, rim: 0.12 }));
}

/** 頭髮：珊瑚橘 → 粉 → 薰衣草紫，高光是一段一段的淺金色 */
function artHair(root, tip) {
  const id = floor(uv().x), a = fract(uv().x), v = uv().y, ao = attribute('color', 'vec4').r;
  const r1 = fract(sin(id.mul(12.9898)).mul(43758.5453));
  let base = mix(color(root), color('#f29a88'), smoothstep(0.05, 0.42, v));
  base = mix(base, color('#d398ae'), smoothstep(0.45, 0.72, v));
  base = mix(base, color(tip), smoothstep(0.70, 0.95, v));
  base = base.mul(r1.mul(0.12).add(0.94));
  base = base.mul(mix(vec3(0.84, 0.64, 0.68), vec3(1), smoothstep(0.45, 0.62, ao)));
  const lit = toonShade(base, { edge: 0.02, soft: 0.10, rim: 0.4 });
  const h = normalView.y.add(sin(a.mul(12.57).add(r1.mul(6.28))).mul(0.055)).add(r1.sub(0.5).mul(0.12));
  const ring = smoothstep(0.30, 0.38, h).mul(float(1).sub(smoothstep(0.50, 0.60, h))).mul(float(1).sub(smoothstep(0.2, 0.42, v)));
  return flat(mix(lit, color('#ffe3a6'), ring.mul(0.62).mul(smoothstep(0.5, 0.8, ao))));
}

const LINED = ['Arms', 'Legs', 'Collar', 'Kneepad', 'Socks', 'Shoe', 'Sole', 'Pin', 'PinGold']; // 小零件不描邊，省面數

/** 介面與 createHeroBody 相同 */
export function createArtBody(hero, { style, info, bones, skeleton, add, own }) {
  const P = hero.parts;
  const colors = {
    Head: info.skin, Hair: '#d97f74', Jersey: style.jersey, Shorts: style.shorts,
    Arms: info.skin, Legs: info.skin, Nails: '#f7b5a6', Collar: style.trim, Kneepad: style.pad, Socks: style.socks, SockBand: style.jersey,
    Shoe: style.shoe, ToeGuard: style.jersey, HeelGuard: style.jersey, Wave: style.accent, Eyestay: style.jersey, ShoeTongue: style.shoe, Sole: '#f7f7f4', Outsole: style.sole, Laces: '#fbfbf6',
    Pin: '#fff3dc', PinGold: '#d3a03c', PinBand: '#e2685c', PinLight: '#ffe99a',
  };
  const g = Object.fromEntries(Object.keys(P).map((k) => [k, own(paint(P[k], colors[k] ?? '#ffffff', k))]));
  const gear = Object.keys(P).filter((k) => !['Head', 'Hair', 'Jersey', 'Shorts'].includes(k));
  const map = {
    face: own(imageTexture(hero.art.face, THREE.SRGBColorSpace)), mask: own(imageTexture(hero.art.mask, THREE.NoColorSpace)),
    jersey: own(jerseyTexture(style, info, true)), shorts: own(shortsTexture(style, info, true)),
  };
  const mood = uniform(0), gaze = uniform(new THREE.Vector2());
  g.Head.setAttribute('color', P.Head.attributes.color); // r＝瀏海的影子、g＝貼五官的範圍
  g.Hair.setAttribute('color', P.Hair.attributes.color);
  // 描邊外殼：每束頭髮各自有邊線，看起來才像畫出來的
  const shell = own(mergeGeometries(['Head', 'Hair', 'Jersey', 'Shorts', ...LINED].map((k) => {
    const s = new THREE.BufferGeometry();
    for (const n of ['position', 'normal', 'skinIndex', 'skinWeight', 'tone']) s.setAttribute(n, g[k].attributes[n]);
    return s.setIndex(g[k].index);
  })));
  const meshes = [
    add(g.Head, own(artFace(map.face, map.mask, info.skin, mood, gaze))),
    add(g.Hair, own(artHair(info.hairColor, info.hairTip))),
    add(own(mergeGeometries(gear.map((k) => g[k]))), toonPalette()),
    add(g.Jersey, own(toonTextured(map.jersey))),
    add(g.Shorts, own(toonTextured(map.shorts))),
    add(shell, outlineMaterial(0.0030, true)),
  ];
  for (const m of meshes) { m.layers.set(DETAIL_LAYER); m.visible = false; }

  const toRest = skeleton.boneInverses[skeleton.bones.indexOf(bones.Head)].clone().invert();
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), aim = new THREE.Vector2();
  return {
    maps: Object.values(map),
    set visible(on) { for (const m of meshes) m.visible = on; },
    update(dt, time, name, lookAt) {
      mood.value = MOODS.indexOf(name);
      aim.set(0, 0);
      if (lookAt) {
        v.copy(lookAt).applyMatrix4(m4.copy(bones.Head.matrixWorld).invert()).applyMatrix4(toRest);
        const o = gazeOffset(v);
        aim.set(o.x * 0.075, -o.y * 0.06);
      }
      aim.x += Math.sin(time * 1.7) * 0.0012;
      gaze.value.lerp(aim, 1 - Math.exp(-dt * 20));
    },
  };
}
