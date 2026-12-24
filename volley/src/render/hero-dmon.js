// D.Mon：穿自己戰鬥服的角色（模型由 blender/build_dmon.py 轉檔）。
// 顏色、遮蔽、光澤、發光與法線都烘焙在貼圖裡；表情是變形目標，視線靠移動眼睛貼圖
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cameraPosition, cameraViewMatrix, dot, float, mix, normalMap, normalWorld, positionGeometry, positionWorld, pow, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { toonLight, outlineMaterial } from './toon.js';
import { imageTexture, only, sampleTone } from './hero-art.js';
import { blendMood, gazeOffset, MORPHS } from './hero-logic.js';
import { DETAIL_LAYER } from './layers.js';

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

function outfit(map, detail) {
  const m = texture(map.mask), n = texture(map.normal), skin = smoothstep(0.3, 0.7, n.b);
  const xy = n.rg.mul(2).sub(1), bump = vec3(n.rg, float(1).sub(dot(xy, xy)).max(0.01).sqrt().mul(0.5).add(0.5));
  const N = detail ? normalMap(bump, vec2(1, -1)).transformNormalByInverseViewMatrix(cameraViewMatrix) : normalWorld.normalize();
  const raw = texture(map.body).rgb;
  const base = mix(raw, pow(raw.max(0.0001), vec3(0.86, 0.72, 0.68)).mul(vec3(1.0, 1.0, 1.02)), skin); // 原模型的皮膚會透光，直接用貼圖會太橘
  return flat(shade(base, { N, ao: mix(m.r, m.r.mul(0.5).add(0.5), skin), gloss: m.g.mul(mix(float(1), float(0.6), skin)), glow: smoothstep(0.1, 0.6, m.b), soft: mix(float(0.3), float(0.45), skin) }));
}

function hair(map) {
  const t = texture(map.hair), V = cameraPosition.sub(positionWorld).normalize(), N = normalWorld.normalize();
  // 原本的髮色很深，遊戲的陰影色會把它壓成黑色，先提亮
  const base = pow(t.rgb.max(0.0001), vec3(0.86)).mul(1.15);
  const h = dot(N, V.add(vec3(0, 0.55, 0)).normalize());
  const ring = smoothstep(0.86, 0.95, h).mul(float(1).sub(smoothstep(0.96, 0.995, h)));
  const col = shade(base, { gloss: float(0.35), soft: 0.42, rim: 0.7 }).add(base.mul(ring).mul(0.9));
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.42 });
  m.colorNode = vec4(col, t.a);
  return m;
}

/** 眼睛貼圖左右鏡射，所以視線的水平位移要看是哪一眼 */
function eyes(map, gaze) {
  const p = uv(), side = positionGeometry.x.sign();
  const move = vec2(gaze.x.mul(side).mul(0.279), gaze.y.mul(-0.3));
  const q = p.sub(move);
  let col = texture(map.eye, q.clamp(0.02, 0.98)).rgb.mul(1.12);
  const lower = smoothstep(0.42, 0.62, q.y).mul(float(1).sub(smoothstep(0.17, 0.22, q.sub(0.5).length()))); // 虹膜下半透光
  col = col.mul(lower.mul(0.9).add(1));
  col = col.mul(mix(vec3(0.46, 0.40, 0.48), vec3(1), smoothstep(0.24, 0.46, p.y))); // 上眼瞼的影子
  const spot = (x, y, r) => float(1).sub(smoothstep(r * 0.7, r, p.sub(move.mul(0.6)).sub(vec2(x, y)).length()));
  // 兩眼的亮點都要在同一側
  const left = float(0.5).sub(side.mul(0.075));
  const dotLight = float(1).sub(smoothstep(0.03, 0.045, p.sub(move.mul(0.6)).sub(vec2(left, 0.42)).length()));
  return flat(mix(col, vec3(1.15), dotLight.max(spot(0.5, 0.6, 0.02).mul(0.35))));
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

/** 介面同 createArtLook（hero-art.js） */
export function createDmonLook(hero, { bones, skeleton, add, own }) {
  const G = prepare(hero);
  const map = Object.fromEntries(Object.entries(hero.art).map(([k, img]) => [k, own(imageTexture(img, k === 'mask' || k === 'normal' ? THREE.NoColorSpace : THREE.SRGBColorSpace))]));
  const gaze = uniform(new THREE.Vector2());
  const cloth = own(outfit(map, true)), locks = own(hair(map));
  const solid = [add(G.OutfitFar, own(outfit(map, false))), add(G.HairFar, locks)];
  const outline = add(G.shellFar, outlineMaterial(0.0030, true));
  const head = add(G.Head, cloth), brows = add(G.Brows, locks);
  const near = [head, brows, add(G.Outfit, cloth), add(G.Eyes, own(eyes(map, gaze))), add(G.Hair, locks), add(G.shell, outlineMaterial(0.0013, true))];
  for (const m of near) { m.layers.set(DETAIL_LAYER); m.visible = false; }

  const toRest = skeleton.boneInverses[skeleton.bones.indexOf(bones.Head)].clone().invert();
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), aim = new THREE.Vector2(), weights = MORPHS.map(() => 0);
  return {
    solid, outline, shadow: G.shadow, girth: 0.72,
    fine: {
      maps: Object.values(map),
      set visible(on) { for (const m of near) m.visible = on; },
      update(dt, time, mood, lookAt) {
        blendMood(weights, mood, dt);
        for (const m of [head, brows]) weights.forEach((w, i) => { m.morphTargetInfluences[i] = w; });
        aim.set(0, 0);
        if (lookAt) {
          v.copy(lookAt).applyMatrix4(m4.copy(bones.Head.matrixWorld).invert()).applyMatrix4(toRest);
          v.y -= 0.082; // gazeOffset 以一般球員的眼睛高度為準，她的眼睛比較高
          const o = gazeOffset(v);
          aim.set(o.x * 0.7, o.y * 0.7);
        }
        aim.x += Math.sin(time * 1.7) * 0.008;
        gaze.value.lerp(aim, 1 - Math.exp(-dt * 20));
      },
    },
  };
}
