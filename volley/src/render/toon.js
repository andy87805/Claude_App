// 卡通著色：明暗兩階＋冷色陰影＋邊緣光，再加反向外殼描邊。
// 光照直接在著色器裡算（不走 three 的燈光），所有角色共用同一組 uniform。
import * as THREE from 'three';
import {
  attribute, cameraPosition, color, dot, float, mix, normalWorld, normalLocal, positionLocal, positionWorld,
  modelWorldMatrix, pow, smoothstep, texture, uniform, uv, vec3, vec4, sin, normalView,
} from 'three/tsl';

export const toonLight = {
  dir: uniform(new THREE.Vector3(-0.45, 0.8, 0.4).normalize()),
  tint: uniform(new THREE.Color('#fffaf0')),
  shade: uniform(new THREE.Color('#d6bccb')), // 陰影偏暖紫；再配合下面的加飽和，皮膚才不會發灰
  rim: uniform(new THREE.Color('#fff3d6')),
};

/** 對任意底色節點套用卡通光照 */
export function toonShade(base, { edge = -0.04, soft = 0.05, shade = toonLight.shade, rim = 0.55 } = {}) {
  const N = normalWorld.normalize();
  const V = cameraPosition.sub(positionWorld).normalize();
  const ndl = dot(N, toonLight.dir);
  const lit = smoothstep(float(edge - soft), float(edge + soft), ndl);
  const deep = smoothstep(float(-0.75), float(-0.55), ndl).mul(0.18).add(0.82); // 背光最深處再暗一階
  const shaded = pow(base.max(0.0001), vec3(1.0, 1.24, 1.18)).mul(shade).mul(deep).mul(0.92);
  const col = mix(shaded, base.mul(toonLight.tint), lit);
  const fres = float(1).sub(dot(N, V).max(0));
  const edgeLight = smoothstep(0.66, 0.78, fres).mul(smoothstep(-0.35, 0.5, dot(N, toonLight.dir).add(N.y.mul(0.35)))).mul(rim);
  return col.add(toonLight.rim.mul(edgeLight).mul(base.mul(0.7).add(0.18)));
}

export function toonTextured(map, opts) {
  const m = new THREE.MeshBasicNodeMaterial(), node = texture(map);
  m.colorNode = vec4(toonShade(node.rgb, opts), 1);
  m.userData.map = node; // 換 .value 就能換貼圖，不必另開材質（也就不必重新編譯）
  return m;
}

/** 頂點顏色版：一個網格放很多種顏色（皮膚、護膝、襪子、鞋子…），省繪圖指令 */
let paletteMat = null;
export function toonPalette() {
  if (paletteMat) return paletteMat;
  paletteMat = new THREE.MeshBasicNodeMaterial();
  paletteMat.colorNode = vec4(toonShade(attribute('tone', 'vec4').rgb), 1);
  return paletteMat;
}

/** 頭髮：髮根到髮尾漸層＋一圈高光（天使圈） */
export function toonHair(root, tip) {
  const m = new THREE.MeshBasicNodeMaterial();
  const t = uv().y;
  const base = mix(color(root), color(tip), smoothstep(0.35, 1.0, t));
  const strand = sin(uv().x.mul(18.85)).mul(0.05);
  const band = normalView.y.add(strand);
  const ring = smoothstep(0.36, 0.42, band).mul(float(1).sub(smoothstep(0.5, 0.56, band))).mul(float(1).sub(smoothstep(0.45, 0.7, t)));
  const lit = toonShade(base, { edge: 0.12, soft: 0.05, rim: 0.7 });
  m.colorNode = vec4(lit.add(mix(color(tip), vec3(1), 0.45).mul(ring).mul(0.42)), 1);
  return m;
}

export function toonColor(c, opts) {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = vec4(toonShade(color(c), opts), 1);
  return m;
}

const colorCache = new Map();
/** 共用的單色卡通材質（道具、球網等）；快取所以不要 dispose */
export function toonMaterial(c) {
  if (!colorCache.has(c)) colorCache.set(c, toonColor(c));
  return colorCache.get(c);
}

// 描邊：沿法線往外推、只畫背面。粗細隨距離加寬，遠處才看得到
function outlineNode(thickness) {
  const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
  const dist = cameraPosition.sub(world).length();
  return positionLocal.add(normalLocal.mul(dist.mul(0.14).add(0.35).clamp(0.4, 1.9).mul(thickness)));
}

const outlineCache = new Map();
export function outlineMaterial(thickness, tone = false) {
  const key = `${thickness}|${tone}`;
  if (!outlineCache.has(key)) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    m.positionNode = outlineNode(float(thickness));
    m.colorNode = tone ? vec4(attribute('tone', 'vec4').rgb.mul(vec3(0.3, 0.22, 0.28)), 1) : vec4(color('#2a2130'), 1);
    outlineCache.set(key, m);
  }
  return outlineCache.get(key);
}

const touchCache = new Map();
/** 最後觸球者外面那圈隊伍色的粗邊 */
export function touchMaterial(c) {
  if (!touchCache.has(c)) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, toneMapped: false });
    m.positionNode = outlineNode(float(0.014));
    m.colorNode = vec4(color(c), 1);
    touchCache.set(c, m);
  }
  return touchCache.get(c);
}

/** 蓋在全身上的一層顏色：體力不夠時閃紅、體力回來時閃藍。@returns 材質，strength 為濃度 */
export function tintMaterial() {
  const strength = uniform(0), tone = uniform(new THREE.Color());
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  m.positionNode = outlineNode(float(0.002));
  m.colorNode = vec4(tone, strength);
  return Object.assign(m, { strength, tone });
}

export function addOutline(mesh, thickness = 0.006) {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  o.name = 'outline';
  mesh.add(o);
  return o;
}
