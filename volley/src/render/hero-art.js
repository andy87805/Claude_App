// 汐暮 澪音：穿自己衣服的角色。整個人（遠、近、影子、倒影）都用 hero_mione.glb，不用共用的球衣身體。
// 顏色來自她的立繪；臉用手繪的眼睛、眉毛和嘴，虹膜跟著球移動
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, cameraPosition, color, dot, float, mix, normalWorld, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { toonLight, toonShade, toonPalette, outlineMaterial } from './toon.js';
import { paint } from './hero.js';
import { MOODS } from './outfit.js';
import { gazeOffset } from './hero-logic.js';
import { DETAIL_LAYER } from './layers.js';

const flat = (node) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(node, 1); return m; };

export function imageTexture(img, space) {
  const t = new THREE.Texture(img);
  t.colorSpace = space; t.flipY = false; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** 臉：底層 → 虹膜（限制在眼白裡）→ 睫毛與眉毛；mood 是第幾格，gaze 是虹膜位移（貼圖座標） */
// 畫面最後的 Neutral 色調映射會把亮膚色壓暗、偏黃，先反向補回來，才會和立繪同色
const FAIR = [1.12, 1.27, 1.38];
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
  col = col.mul(mix(vec3(...FAIR), vec3(1.08), m.r.max(m.g).mul(inside))); // 眼睛、眉毛只提亮，不改色相
  // 瀏海落在額頭的影子
  const drawn = m.r.max(m.g).mul(inside); // 眼睛和眉毛不跟著變暗
  col = col.mul(mix(vec3(0.97, 0.80, 0.76), vec3(1), smoothstep(0.35, 0.6, info.r).max(drawn)));
  return flat(toonShade(col, { edge: -0.36, soft: 0.16, shade: vec3(0.93, 0.80, 0.82), rim: 0.12 }));
}

/** 衣服與頭髮：立繪本身已經畫了陰影，再套一般的卡通陰影會太黑，所以只輕輕壓一層；dark 是縫隙深處的顏色 */
function artSurface(map, dark, shade, rim) {
  const N = normalWorld.normalize(), V = cameraPosition.sub(positionWorld).normalize();
  const base = texture(map).rgb.mul(mix(vec3(...dark), vec3(1), smoothstep(0.35, 0.8, attribute('color', 'vec4').r)));
  const lit = smoothstep(-0.3, 0.12, dot(N, toonLight.dir));
  const edge = smoothstep(0.62, 0.8, float(1).sub(dot(N, V).max(0))).mul(smoothstep(-0.3, 0.6, dot(N, toonLight.dir).add(N.y.mul(0.35)))).mul(rim);
  const col = base.mul(mix(vec3(...shade), toonLight.tint, lit)).add(toonLight.rim.mul(edge).mul(base.mul(0.7).add(0.05)));
  // 畫面最後的 Neutral 色調映射會把深色再壓暗（扣掉最小的色版），先加回來，深藍外套才會和立繪同色
  const low = col.r.min(col.g).min(col.b).clamp(0, 0.04);
  return flat(col.add(low.div(6.25).sqrt().sub(low).mul(0.85)));
}

/** 描邊要深一階的同色，所以先把貼圖顏色存到頂點上 */
export function sampleTone(geo, img) {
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

export const only = (geo, names) => {
  const g = new THREE.BufferGeometry();
  for (const n of names) g.setAttribute(n, geo.attributes[n]);
  return g.setIndex(geo.index);
};

// 單色小零件：指甲與燈塔髮夾
const FLAT = { Nails: '#f7b5a6', Pin: '#fff3dc', PinGold: '#d3a03c', PinBand: '#e2685c', PinLight: '#ffe99a' };
const PIN = ['Pin', 'PinGold', 'PinBand', 'PinLight'];

/** 每個人共用的幾何只算一次 */
function prepare(hero) {
  if (hero.ready) return hero.ready;
  const P = hero.parts, skin = { Face: 1, FaceFar: 1, Arms: 1, ArmsFar: 1 }, g = {};
  // 手和脖子跟著臉；頂點顏色存不下超過 1 的值，等比例縮回來才不會變色
  const lit = new THREE.Color(hero.skin).toArray().map((x, i) => x * FAIR[i]), most = Math.max(1, ...lit), fair = `#${new THREE.Color().setRGB(...lit.map((x) => x / most)).getHexString()}`;
  for (const k of Object.keys(P)) {
    g[k] = paint(P[k], FLAT[k] ?? (k.startsWith('Arms') ? fair : hero.skin), k);
    g[k].setAttribute('color', P[k].attributes.color); // r＝遮蔽、g＝貼五官的範圍
    if (!skin[k] && !FLAT[k]) sampleTone(g[k], k.startsWith('Hair') ? hero.art.hair : hero.art.body);
  }
  // 腋下、衣服夾層這種縫隙不描邊，否則外殼會穿出來變成黑塊
  const open = (geo) => {
    const at = geo.index.array, ao = geo.attributes.color, keep = [];
    for (let i = 0; i < at.length; i += 3) if (Math.min(ao.getX(at[i]), ao.getX(at[i + 1]), ao.getX(at[i + 2])) > 0.6) keep.push(at[i], at[i + 1], at[i + 2]);
    return keep;
  };
  const shell = (names) => mergeGeometries(names.map((k) => {
    const s = only(g[k], ['position', 'normal', 'skinIndex', 'skinWeight', 'tone']);
    return s.setIndex(new THREE.BufferAttribute(new Uint32Array(open(g[k])), 1));
  }));
  hero.ready = {
    ...g, small: mergeGeometries([g.Arms, g.Nails, ...PIN.map((k) => g[k])]), smallFar: mergeGeometries([g.ArmsFar, ...PIN.map((k) => g[k])]),
    shell: shell(['Face', 'Outfit', 'Hair', 'Arms', 'Pin', 'PinGold']), shellFar: shell(['FaceFar', 'OutfitFar', 'HairFar', 'ArmsFar']),
    shadow: mergeGeometries(['FaceFar', 'OutfitFar', 'HairFar', 'ArmsFar'].map((k) => only(g[k], ['position', 'normal', 'skinIndex', 'skinWeight']))),
  };
  return hero.ready;
}

/**
 * @param hero loadHero() 的結果
 * @returns {{solid, outline, shadow, fine}} solid＝遠看與倒影用的網格、outline＝它的描邊、shadow＝影子的幾何、fine＝近看版（介面同 createHeroBody）
 */
export function createArtLook(hero, { info, bones, skeleton, add, own }) {
  hero.skin = info.skin;
  const G = prepare(hero);
  const srgb = (img) => own(imageTexture(img, THREE.SRGBColorSpace));
  const map = { face: srgb(hero.art.face), mask: own(imageTexture(hero.art.mask, THREE.NoColorSpace)), body: srgb(hero.art.body), hair: srgb(hero.art.hair) };
  const mood = uniform(0), gaze = uniform(new THREE.Vector2());
  const face = own(artFace(map.face, map.mask, info.skin, mood, gaze));
  const cloth = own(artSurface(map.body, [0.66, 0.60, 0.72], [0.74, 0.70, 0.82], 0.35));
  const hair = own(artSurface(map.hair, [0.82, 0.62, 0.68], [0.86, 0.74, 0.82], 0.35));
  hair.side = THREE.DoubleSide;
  cloth.side = THREE.DoubleSide; // 手抬起來時會從袖口、腋下看到內側
  const solid = [add(G.FaceFar, face), add(G.OutfitFar, cloth), add(G.HairFar, hair), add(G.smallFar, toonPalette())];
  const outline = add(G.shellFar, outlineMaterial(0.0036, true));
  const near = [add(G.Face, face), add(G.Outfit, cloth), add(G.Hair, hair), add(G.small, toonPalette()), add(G.shell, outlineMaterial(0.0024, true))];
  for (const m of near) { m.layers.set(DETAIL_LAYER); m.visible = false; }

  const toRest = skeleton.boneInverses[skeleton.bones.indexOf(bones.Head)].clone().invert();
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), aim = new THREE.Vector2();
  return {
    solid, outline, shadow: G.shadow,
    fine: {
      maps: Object.values(map),
      set visible(on) { for (const m of near) m.visible = on; },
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
    },
  };
}
