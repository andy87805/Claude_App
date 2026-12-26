// 穿自己衣服的角色：D.Mon（blender/build_dmon.py）與汐暮 澪音（blender/build_mione.py），兩人用同一套材質。
// 顏色、遮蔽、光澤、發光與法線都烘焙在貼圖裡；表情是變形目標，視線靠移動眼睛貼圖
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cameraPosition, cameraViewMatrix, dot, float, mix, normalMap, normalWorld, positionGeometry, positionWorld, pow, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { toonLight, outlineMaterial } from './toon.js';
import { blendMood, gazeOffset, MORPHS } from './hero-logic.js';
import { DETAIL_LAYER } from './layers.js';

function imageTexture(img, space) {
  const t = new THREE.Texture(img);
  t.colorSpace = space; t.flipY = false; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** 描邊要深一階的同色，所以先把貼圖顏色存到頂點上 */
function sampleTone(geo, img) {
  const w = img.naturalWidth >> 2, h = img.naturalHeight >> 2;
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  c.drawImage(img, 0, 0, w, h);
  const px = c.getImageData(0, 0, w, h).data, at = geo.attributes.uv, tone = new Uint8Array(at.count * 4), k = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    const o = (Math.min(h - 1, Math.floor(at.getY(i) * h)) * w + Math.min(w - 1, Math.floor(at.getX(i) * w))) * 4;
    k.setRGB(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255, THREE.SRGBColorSpace);
    tone.set([k.r * 255, k.g * 255, k.b * 255, 255].map(Math.round), i * 4);
  }
  geo.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true));
  return geo;
}

const only = (geo, names) => {
  const g = new THREE.BufferGeometry();
  for (const n of names) g.setAttribute(n, geo.attributes[n]);
  return g.setIndex(geo.index);
};

/** 兩人不同的地方：膚色與髮色的提亮、虹膜大小、眼睛高度 */
const TRAITS = {
  // 原模型的皮膚會透光，直接用貼圖會太橘；原本的髮色很深，陰影色會把它壓成黑色
  dmon: { skin: [[0.86, 0.72, 0.68], [1.0, 1.0, 1.02]], hair: [0.86, 1.15, 0.9], soft: 0.42, eye: { lift: 1.12, glow: 0.9, iris: 0.22, spots: [[0.075, 0.42, 0.045, 1], [0, 0.6, 0.02, 0.35]], edge: 0.7, tall: 1, lid: [0.24, 0.46], dim: [0.46, 0.40, 0.48], move: 1 }, eyeHeight: 0.082, girth: 0.72 },
  mione: { skin: [[1.05, 1.05, 1.05], [1.0, 0.93, 0.9]], hair: [0.95, 1.1, 0.25], soft: 0.5, eye: { lift: 1, glow: 0, iris: 0.325, spots: [[0.161, 0.355, 0.084, 1], [-0.145, 0.656, 0.032, 0.8]], edge: 0.88, tall: 1.18, lid: [0.17, 0.3], dim: [0.80, 0.76, 0.85], move: 0.7 }, eyeHeight: 0, girth: 0.72 },
};

const flat = (node) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(node, 1); return m; };

// 畫面最後的 Neutral 色調映射會扣掉最小的色版，深色會更黑、更豔；先補回來才會和原模型同色
const lift = (col) => { const low = col.r.min(col.g).min(col.b).clamp(0, 0.04); return col.add(low.div(6.25).sqrt().sub(low).mul(0.9)); };

/** 介於卡通與寫實之間：明暗交界柔和、縫隙變暗、盔甲有高光，但仍用全場共用的光源與陰影色 */
function shade(base, { N = normalWorld.normalize(), ao = float(1), gloss = float(0.2), glow = float(0), edge = 0.02, soft = 0.3, rim = 0.4 } = {}) {
  const V = cameraPosition.sub(positionWorld).normalize(), L = toonLight.dir;
  const ndl = dot(N, L).add(ao.sub(1).mul(0.4));
  const lit = smoothstep(float(edge).sub(soft), float(edge).add(soft), ndl);
  const deep = smoothstep(-0.95, -0.3, ndl).mul(0.2).add(0.8);
  const dark = pow(base.max(0.0001), vec3(1.0, 1.1, 1.05)).mul(toonLight.shade).mul(deep).mul(0.86);
  let col = mix(dark, base.mul(toonLight.tint).mul(1.12), lit).mul(mix(vec3(0.62, 0.58, 0.66), vec3(1), smoothstep(0.1, 0.85, ao)));
  const H = L.add(V).normalize(), shine = gloss.mul(gloss);
  col = col.add(vec3(pow(dot(N, H).max(0), mix(float(10), float(90), shine)).mul(shine).mul(0.55).mul(lit)));
  // 天光反射：朝上的亮面盔甲帶一點淡藍
  const fres = float(1).sub(dot(N, V).max(0));
  col = col.add(vec3(0.75, 0.86, 1).mul(pow(fres, float(3))).mul(shine).mul(N.y.mul(0.5).add(0.5)).mul(ao).mul(0.35));
  const edgeLight = smoothstep(0.62, 0.86, fres).mul(smoothstep(-0.35, 0.5, dot(N, L).add(N.y.mul(0.35)))).mul(rim).mul(ao);
  col = col.add(toonLight.rim.mul(edgeLight).mul(base.mul(0.7).add(0.06)));
  return lift(mix(col, base.mul(1.5), glow));
}

function outfit(map, detail, trait) {
  const m = texture(map.mask), n = texture(map.normal), skin = smoothstep(0.3, 0.7, n.b);
  const xy = n.rg.mul(2).sub(1), bump = vec3(n.rg, float(1).sub(dot(xy, xy)).max(0.01).sqrt().mul(0.5).add(0.5));
  const N = detail ? normalMap(bump, vec2(1, -1)).transformNormalByInverseViewMatrix(cameraViewMatrix) : normalWorld.normalize();
  const raw = texture(map.body).rgb;
  const base = mix(raw, pow(raw.max(0.0001), vec3(...trait.skin[0])).mul(vec3(...trait.skin[1])), skin);
  return flat(shade(base, { N, ao: mix(m.r, m.r.mul(0.5).add(0.5), skin), gloss: m.g.mul(mix(float(1), float(0.6), skin)), glow: smoothstep(0.1, 0.6, m.b), soft: mix(float(0.3), float(0.45), skin) }));
}

function hair(map, trait) {
  const t = texture(map.hair), V = cameraPosition.sub(positionWorld).normalize(), N = normalWorld.normalize();
  const [curve, lighten, sheen] = trait.hair;
  const base = pow(t.rgb.max(0.0001), vec3(curve)).mul(lighten);
  const h = dot(N, V.add(vec3(0, 0.55, 0)).normalize());
  const ring = smoothstep(0.86, 0.95, h).mul(float(1).sub(smoothstep(0.96, 0.995, h)));
  const col = shade(base, { gloss: float(0.35), soft: trait.soft, rim: 0.7 }).add(base.mul(ring).mul(sheen));
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.42 });
  m.colorNode = vec4(col, t.a);
  return m;
}

/** 眼睛貼圖左右鏡射，所以視線的水平位移要看是哪一眼 */
function eyes(map, gaze, { eye: e }) {
  const p = uv(), side = positionGeometry.x.sign();
  const move = vec2(gaze.x.mul(side).mul(0.279 * e.move), gaze.y.mul(-0.3 * e.move));
  const q = p.sub(move);
  let col = texture(map.eye, q.clamp(0.02, 0.98)).rgb.mul(e.lift);
  const lower = smoothstep(0.42, 0.62, q.y).mul(float(1).sub(smoothstep(e.iris - 0.05, e.iris, q.sub(0.5).length()))); // 虹膜下半透光
  col = col.mul(lower.mul(e.glow).add(1));
  col = col.mul(mix(vec3(...e.dim), vec3(1), smoothstep(...e.lid, p.y))); // 上眼瞼的影子
  // 反光：兩眼都要在同一側，所以水平位置看是哪一眼
  let shine = float(0);
  for (const [x, y, r, k] of e.spots) {
    const d = p.sub(move.mul(0.6)).sub(vec2(float(0.5).sub(side.mul(x)), y));
    shine = shine.max(float(1).sub(smoothstep(r * e.edge, r, vec2(d.x, d.y.mul(e.tall)).length())).mul(k));
  }
  return flat(mix(col, vec3(1.15), shine));
}

function prepare(hero) {
  if (hero.ready) return hero.ready;
  const P = hero.parts;
  const plain = ['position', 'normal', 'skinIndex', 'skinWeight'];
  const shell = (k) => {
    const s = only(sampleTone(P[k], hero.art.body), [...plain, 'tone']), at = P[k].index.array, line = P[k].attributes.color;
    if (!line) return s;
    const keep = []; // 頂點顏色標明不描邊的薄片（耳機天線）略過
    for (let i = 0; i < at.length; i += 3) if (line.getX(at[i]) > 0.5) keep.push(at[i], at[i + 1], at[i + 2]);
    return s.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  };
  hero.ready = { ...P, shell: shell('Outfit'), shellFar: shell('OutfitFar'), shadow: mergeGeometries(['OutfitFar', 'HairFar'].map((k) => only(P[k], plain))) };
  return hero.ready;
}

/** 回傳的介面同 characters.js 的 createPlainLook */
export function createSuitLook(hero, { bones, skeleton, add, own }) {
  const G = prepare(hero), trait = TRAITS[hero.id];
  const map = Object.fromEntries(Object.entries(hero.art).map(([k, img]) => [k, own(imageTexture(img, k === 'mask' || k === 'normal' ? THREE.NoColorSpace : THREE.SRGBColorSpace))]));
  const gaze = uniform(new THREE.Vector2());
  const cloth = own(outfit(map, true, trait)), locks = own(hair(map, trait));
  const solid = [add(G.OutfitFar, own(outfit(map, false, trait))), add(G.HairFar, locks)];
  const outline = add(G.shellFar, outlineMaterial(0.0030, true));
  const faces = [add(G.Head, cloth), ...(G.Brows ? [add(G.Brows, locks)] : [])]; // 澪音的眉毛畫在臉上，沒有另外的零件
  const near = [...faces, add(G.Outfit, cloth), add(G.Eyes, own(eyes(map, gaze, trait))), add(G.Hair, locks), add(G.shell, outlineMaterial(0.0013, true))];
  for (const m of near) { m.layers.set(DETAIL_LAYER); m.visible = false; }

  const toRest = skeleton.boneInverses[skeleton.bones.indexOf(bones.Head)].clone().invert();
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), aim = new THREE.Vector2(), weights = MORPHS.map(() => 0);
  return {
    solid, outline, shadow: G.shadow, girth: trait.girth,
    fine: {
      maps: Object.values(map),
      set visible(on) { for (const m of near) m.visible = on; },
      update(dt, time, mood, lookAt) {
        blendMood(weights, mood, dt);
        for (const m of faces) weights.forEach((w, i) => { m.morphTargetInfluences[i] = w; });
        aim.set(0, 0);
        if (lookAt) {
          v.copy(lookAt).applyMatrix4(m4.copy(bones.Head.matrixWorld).invert()).applyMatrix4(toRest);
          v.y -= trait.eyeHeight; // gazeOffset 以一般球員的眼睛高度為準
          const o = gazeOffset(v);
          aim.set(o.x * 0.7, o.y * 0.7);
        }
        aim.x += Math.sin(time * 1.7) * 0.008;
        gaze.value.lerp(aim, 1 - Math.exp(-dt * 20));
      },
    },
  };
}
