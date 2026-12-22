// 精細角色的材質：保留卡通分明的明暗，但加上環境遮蔽、皮膚血色、布料織紋與眼球
import * as THREE from 'three';
import {
  attribute, cameraPosition, color, dot, float, floor, fract, fwidth, max, mix, normalView, normalWorld, positionWorld, pow, sin, smoothstep, texture, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { toonLight } from './toon.js';

const toneAttr = () => attribute('tone', 'vec4'); // rgb 底色、a 環境遮蔽

/** @param kind skin 0…1 皮膚比重、gloss 0…1 光澤 */
export function heroShade(base, ao, { skin = float(0), gloss = float(0.1), edge = 0, soft = 0.09, rim = 0.5, fold = 0.75 } = {}) {
  const N = normalWorld.normalize();
  const V = cameraPosition.sub(positionWorld).normalize();
  const L = toonLight.dir;
  // 遮蔽越深，越早落入陰影：皺褶的影子邊界因此乾淨
  const ndl = dot(N, L).add(ao.sub(1).mul(fold));
  const width = mix(float(soft), float(soft * 2.1), skin);
  const lit = smoothstep(float(edge).sub(width), float(edge).add(width), ndl);
  const deep = smoothstep(-0.95, -0.35, ndl).mul(0.24).add(0.76);
  const shaded = pow(base.max(0.0001), mix(vec3(1.0, 1.16, 1.12), vec3(1.0, 1.15, 1.08), skin)).mul(toonLight.shade).mul(deep).mul(0.93);
  let col = mix(shaded, base.mul(toonLight.tint), lit);
  // 皮膚在明暗交界透出血色
  const band = lit.mul(float(1).sub(lit)).mul(4);
  col = col.mul(mix(vec3(1), vec3(1.05, 0.93, 0.90), band.mul(skin)));
  // 縫隙深處偏暖的暗色
  const deepAo = smoothstep(0.2, 0.95, ao);
  col = col.mul(mix(mix(vec3(0.60, 0.60, 0.68), vec3(0.84, 0.64, 0.62), skin), vec3(1), deepAo));
  const H = L.add(V).normalize();
  const spec = pow(dot(N, H).max(0), mix(float(26), float(60), gloss)).mul(gloss).mul(lit).mul(0.5);
  const fres = float(1).sub(dot(N, V).max(0));
  const edgeLight = smoothstep(0.62, 0.86, fres).mul(smoothstep(-0.35, 0.5, dot(N, L).add(N.y.mul(0.35)))).mul(rim).mul(ao);
  return col.add(vec3(spec)).add(toonLight.rim.mul(edgeLight).mul(base.mul(0.7).add(0.14)));
}

const material = (node) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(node, 1); return m; };

/** 頭部：貼圖畫膚色與腮紅，立體五官由模型與遮蔽呈現 */
export function heroSkin(map) {
  const t = toneAttr();
  return material(heroShade(texture(map).rgb.mul(t.rgb), t.a, { skin: float(1), gloss: float(0.16), edge: 0.02, soft: 0.30, rim: 0.35, fold: 0.55 }));
}

/** 單色部位：surf.r 皮膚、surf.g 光澤 */
export function heroPalette() {
  const t = toneAttr(), s = attribute('surf', 'vec4');
  return material(heroShade(t.rgb, t.a, { skin: s.r, gloss: s.g, edge: s.r.mul(0.02), soft: 0.28, rim: 0.4 }));
}

let knit = null;
/** 針織布紋（可重複的小圖，遠看由 mipmap 自然淡掉） */
function knitTexture() {
  if (knit) return knit;
  const n = 64, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const ox = x * 8 + (y % 2) * 4;
    for (const w of [0, -n]) {
      g.fillStyle = '#a6a6a6'; g.beginPath(); g.ellipse(ox + w + 2.4, y * 8 + 4, 1.5, 3.4, 0.45, 0, 7); g.fill();
      g.beginPath(); g.ellipse(ox + w + 5.6, y * 8 + 4, 1.5, 3.4, -0.45, 0, 7); g.fill();
      g.fillStyle = '#565656'; g.beginPath(); g.ellipse(ox + w + 4, y * 8 + 7, 1.0, 1.3, 0, 0, 7); g.fill();
    }
  }
  knit = new THREE.CanvasTexture(c);
  knit.wrapS = knit.wrapT = THREE.RepeatWrapping;
  knit.anisotropy = 8;
  return knit;
}

/** 球衣球褲；repeat 為整張 UV 要重複幾次布紋 */
export function heroCloth(map, repeat) {
  const t = toneAttr();
  const weave = texture(knitTexture(), uv().mul(vec2(...repeat))).r.sub(0.5);
  const base = texture(map).rgb;
  return material(heroShade(base.mul(weave.mul(0.34).add(1)), t.a.add(weave.mul(0.10)), { gloss: float(0.16), edge: 0.0, soft: 0.36, fold: 0.7, rim: 0.45 }));
}

/** 頭髮：每一束有自己的深淺，高光沿著髮束斷開成細條 */
export function heroHair(root, tip) {
  const t = toneAttr(), id = floor(uv().x), a = fract(uv().x), v = uv().y;
  const r1 = fract(sin(id.mul(12.9898)).mul(43758.5453)), r2 = fract(sin(id.mul(78.233)).mul(12543.123));
  const strands = sin(a.mul(75.4).add(r1.mul(6.28))).mul(0.5).add(sin(a.mul(188.5).add(r2.mul(6.28))).mul(0.3));
  // 每個像素跨過太多髮絲時就淡掉，避免遠看閃爍
  const near = float(1).sub(smoothstep(0.03, 0.14, fwidth(uv().x)));
  let base = mix(color(root), color(tip), smoothstep(float(0.30), float(1.05), v.add(r2.sub(0.5).mul(0.22))));
  base = base.mul(r1.mul(0.18).add(0.91)).mul(strands.mul(0.07).mul(near).add(1));
  const lit = heroShade(base, t.a, { gloss: float(0.14), edge: 0.06, soft: 0.42, rim: 0.7, fold: 0.7 });
  // 天使圈：上緣銳利、下緣拖成一絲一絲
  const h = normalView.y.add(r1.sub(0.5).mul(0.10)).add(strands.mul(0.03).mul(near));
  const ring = smoothstep(0.22, 0.46, h).mul(float(1).sub(smoothstep(0.46, 0.74, h)));
  const thin = smoothstep(0.62, 0.67, h).mul(float(1).sub(smoothstep(0.68, 0.72, h))).mul(0.45);
  const shine = max(ring, thin).mul(float(1).sub(smoothstep(0.5, 0.8, v))).mul(t.a);
  return material(lit.add(mix(color(tip), vec3(1, 0.86, 0.68), 0.22).mul(shine).mul(0.55)));
}

/** 眼球：uv 為離眼睛中心的公分數；gaze 是虹膜位移 */
export function heroEye(iris, gaze) {
  const p = uv();
  const q = p.sub(gaze).sub(vec2(0, 0.20)).div(vec2(1.15, 1.18));
  const t = texture(iris, vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)));
  const inside = float(1).sub(smoothstep(0.985, 1.0, q.length()));
  const sclera = mix(vec3(0.80, 0.80, 0.90), vec3(1.0, 0.99, 0.985), smoothstep(1.2, 0.25, p.y));
  let col = mix(sclera, t.rgb, t.a.mul(inside));
  // 上眼瞼的影子
  col = col.mul(mix(vec3(0.50, 0.44, 0.60), vec3(1), smoothstep(1.32, 0.60, p.y)));
  const spot = (x, y, rx, ry) => float(1).sub(smoothstep(0.82, 1.0, p.sub(gaze.mul(0.55)).sub(vec2(x, y)).div(vec2(rx, ry)).length()));
  col = mix(col, vec3(1.25), spot(-0.34, 0.56, 0.22, 0.25));
  col = mix(col, vec3(1.05), spot(0.38, -0.30, 0.12, 0.13).mul(0.85));
  return material(col);
}
