// 公園與沙灘：卡通天空、淡淡的遠霧
import * as THREE from 'three';
import { abs, attribute, float, max, mix, normalLocal, positionLocal, positionWorld, sin, smoothstep, step, texture, time, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Solid, rgb, random, courtLines, floorMesh, shadowCatcher, noiseTexture, hazed, skyDome, buildCrowd } from './kit.js';

const SKY = { top: '#5f9bf5', bottom: '#a5d2fb' };

/** 樹冠：幾顆揉過的球，用雜訊貼圖點出葉子的明暗 */
function buildTrees(spots, haze) {
  const rnd = random(19), blob = (r, x, y, z) => {
    const g = new THREE.IcosahedronGeometry(r, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i) / r, b = p.getY(i) / r, c = p.getZ(i) / r;
      const k = 1 + 0.07 * Math.sin(a * 9 + x * 5) * Math.cos(b * 8 + z * 3) + 0.045 * Math.sin(c * 21 + a * 17) + 0.035 * Math.sin(b * 31 + c * 13);
      p.setXYZ(i, a * r * k + x, b * r * 0.92 * k + y, c * r * k + z);
    }
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    return g;
  };
  const crown = mergeGeometries([blob(1.85, 0, 2.95, 0), blob(1.3, 0.95, 2.45, 0.35), blob(1.3, -0.95, 2.5, -0.25), blob(1.25, 0.2, 2.35, 0.95), blob(1.25, 0.1, 3.75, 0.1), blob(1.25, -0.2, 2.4, -0.95)]);
  crown.computeVertexNormals();
  const leaf = new THREE.MeshBasicNodeMaterial();
  const n = noiseTexture(), w = positionWorld;
  const dab = texture(n, vec2(w.x.add(w.z.mul(0.7)), w.y.mul(1.4)).mul(0.36)).g;
  const up = normalLocal.y.mul(0.5).add(0.5).add(normalLocal.x.mul(-0.12));
  let col = mix(rgb('#3f6a38'), rgb('#84b356'), smoothstep(0.25, 0.75, up.add(dab.sub(0.5).mul(0.9))));
  col = mix(col, rgb('#a9cc67'), step(0.62, dab).mul(smoothstep(0.45, 0.8, up)));
  col = mix(col, rgb('#2f5230'), step(dab, 0.36).mul(smoothstep(0.75, 0.3, up)));
  leaf.colorNode = vec4(hazed(col, haze), 1);
  const s = new Solid();
  s.add(new THREE.CylinderGeometry(0.2, 0.32, 2, 8), '#6f5140', { at: [0, 1.0, 0] });
  const trunk = s.mesh(haze), out = new THREE.Group();
  const A = new THREE.InstancedMesh(crown, leaf, spots.length), B = new THREE.InstancedMesh(trunk.geometry, trunk.material, spots.length), d = new THREE.Object3D();
  spots.forEach(([x, z, k], i) => {
    d.position.set(x, 0, z); d.rotation.y = rnd() * 6.28; d.scale.setScalar(k); d.updateMatrix();
    A.setMatrixAt(i, d.matrix); B.setMatrixAt(i, d.matrix);
  });
  A.frustumCulled = B.frustumCulled = false;
  out.add(A, B);
  return out;
}

/** 草叢或沙灘草：一小簇一小簇的葉片 */
function buildTufts(count, place, colors, seed, haze) {
  const rnd = random(seed), pos = [], col = [], c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [x, z] = place(rnd), h = 0.12 + rnd() * 0.2;
    for (let k = 0; k < 3; k++) {
      const a = rnd() * 6.28, w = 0.03, dx = Math.cos(a), dz = Math.sin(a), ox = (rnd() - 0.5) * 0.18, oz = (rnd() - 0.5) * 0.18;
      pos.push(x + ox - dz * w, 0, z + oz + dx * w, x + ox + dz * w, 0, z + oz - dx * w, x + ox + dx * h * 0.45, h, z + oz + dz * h * 0.45);
      c.set(colors[Math.floor(rnd() * colors.length)]);
      for (let j = 0; j < 3; j++) col.push(c.r * (j === 2 ? 1.12 : 0.9), c.g * (j === 2 ? 1.12 : 0.9), c.b * (j === 2 ? 1.12 : 0.9));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  m.colorNode = vec4(hazed(attribute('color', 'vec3'), haze), 1);
  return new THREE.Mesh(g, m);
}

export function buildParkStage() {
  const root = new THREE.Group(), haze = { color: '#b4d5de', near: 13, far: 52, max: 0.88 };
  root.add(skyDome({ ...SKY, amount: 0.55 }));
  const p = positionWorld.xz, n = noiseTexture();
  const stripe = step(0.5, p.x.div(6.4).add(100.25).fract()); // 割草機留下的深淺條紋
  const spot = texture(n, p.mul(0.33)).g, big = texture(n, p.mul(0.05)).r;
  let col = mix(rgb('#6aa35a'), rgb('#82b872'), stripe.mul(0.55).add(big.mul(0.45)));
  col = mix(col, rgb('#5c9450'), smoothstep(0.55, 0.7, spot).mul(0.35));
  col = mix(col, rgb('#95c77e'), smoothstep(0.42, 0.3, spot).mul(0.3));
  const { line } = courtLines(false, 0.032);
  col = mix(col, rgb('#f2dc4e'), line.mul(0.95));
  root.add(floorMesh(150, 150, hazed(col, haze)), shadowCatcher('#123d2c', 0.5));
  const rnd = random(23), spots = [];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * 6.283 + rnd() * 0.08, r = 1 + rnd() * 0.22;
    spots.push([Math.cos(a) * 25 * r, Math.sin(a) * 19 * r, 1.05 + rnd() * 0.45]);
  }
  for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283 + 0.07, r = 1 + rnd() * 0.3; spots.push([Math.cos(a) * 40 * r, Math.sin(a) * 34 * r, 1.5 + rnd() * 0.6]); }
  root.add(buildTrees(spots, haze));
  root.add(buildTufts(5200, (r) => {
    for (;;) { const x = (r() - 0.5) * 56, z = (r() - 0.5) * 44; if (Math.abs(x) > 14 || Math.abs(z) > 8) return [x, z]; }
  }, ['#6fa85c', '#7fb768', '#5e9750', '#8fc274'], 41, haze));
  return { root, crowd: null, festive: [], net: { post: '#cf3b3b', postTop: '#cf3b3b' }, background: '#a5d2fb' };
}

function palm(s, x, z, h, rnd) {
  const lean = (rnd() - 0.5) * 0.9, top = [x + lean, h, z + (rnd() - 0.5) * 0.8];
  let prev = [x, 0, z];
  for (let i = 1; i <= 6; i++) {
    const u = i / 6, q = [x + (top[0] - x) * u * u, h * u, z + (top[2] - z) * u * u];
    s.rod(prev, q, 0.2 - u * 0.07, i % 2 ? '#a5764c' : '#936640', 7);
    prev = q;
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * 6.283 + rnd() * 0.3, L = 2.1 + rnd() * 0.5, dx = Math.cos(a), dz = Math.sin(a), wide = 0.42, col = k % 2 ? '#79c25a' : '#9bd563';
    const at = (u, side) => [top[0] + dx * L * u - dz * side * wide * Math.sin(Math.min(1, u * 1.15 + 0.12) * Math.PI) , top[1] + 0.55 * Math.sin(u * 2.6) - u * u * 1.25 - Math.abs(side) * 0.12, top[2] + dz * L * u + dx * side * wide * Math.sin(Math.min(1, u * 1.15 + 0.12) * Math.PI)];
    for (let i = 0; i < 5; i++) for (const side of [-1, 1]) s.quad(at(i / 5, 0), at((i + 1) / 5, 0), at((i + 0.8) / 5, side), at((i + 0.05) / 5, side), side > 0 ? col : '#5fa94c', { flat: true });
  }
}

export function buildBeachStage(quality) {
  const root = new THREE.Group(), haze = { color: '#a8cdf0', near: 22, far: 70, max: 0.7 };
  root.add(skyDome({ ...SKY, amount: 0.62 }));
  const p = positionWorld.xz, n = noiseTexture();
  // 海在 −z 與兩端；沙灘在前面
  const shore = p.y.add(17).add(sin(p.x.mul(0.21)).mul(0.9)).add(sin(p.x.mul(0.07).add(1)).mul(1.4));
  const ripple = texture(n, p.mul(vec2(0.045, 0.2))).g, grain = texture(n, p.mul(0.5)).g;
  let sand = mix(rgb('#e2d5b3'), rgb('#eadfc0'), smoothstep(0.35, 0.65, ripple));
  sand = sand.mul(mix(float(0.97), float(1.03), grain));
  sand = mix(sand, rgb('#b9a987'), smoothstep(2.6, 0.6, shore).mul(0.7));
  const wave = shore.add(sin(time.mul(0.7).add(p.x.mul(0.1))).mul(0.5));
  let sea = mix(rgb('#7fd0dc'), rgb('#5fa6dc'), smoothstep(0, -14, shore));
  const crest = texture(n, vec2(p.x.mul(0.03), p.y.mul(0.16).add(time.mul(0.02)))).g;
  sea = mix(sea, rgb('#eaf7fb'), smoothstep(0.6, 0.66, crest).mul(0.55));
  let col = mix(sand, sea, step(wave, 0));
  col = mix(col, rgb('#ffffff'), smoothstep(0.42, 0.2, abs(wave)).mul(0.9));
  const { line } = courtLines(false, 0.03);
  col = mix(col, rgb('#4a6bd0'), line);
  root.add(floorMesh(220, 190, hazed(col, haze)), shadowCatcher('#4a4440', 0.42));

  const s = new Solid([-0.42, 0.75, -0.4], 0.8), rnd = random(29);
  // 岸上（+z）的旅館：一層一層往後退、帶弧度的白陽台
  for (const [cx, cz, w, floors] of [[-16, 34, 26, 6], [16, 36, 30, 7], [44, 33, 18, 5], [-44, 35, 20, 6]]) {
    for (let f = 0; f < floors; f++) {
      const k = 1 - f * 0.075, y = f * 2.3;
      s.box(cx, y + 1.15, cz + f * 0.9, w * k, 2.3, 8, '#8fb0dc');
      s.box(cx, y + 0.5, cz - 4.6 + f * 0.9, w * k + 0.8, 0.95, 1.6, '#e2edfa');
      for (let x = -w * k / 2 + 1; x < w * k / 2 - 0.5; x += 2.2) s.box(cx + x, y + 1.55, cz - 4.02 + f * 0.9, 1.35, 1.2, 0.1, '#5f86bd', { flat: true });
    }
  }
  // 木圍欄與步道
  s.box(0, 0.06, 17.6, 90, 0.12, 5, '#c79a68');
  for (let x = -40; x <= 40; x += 2.4) s.box(x, 0.6, 14.9, 0.16, 1.2, 0.16, '#a8733f');
  for (const y of [0.55, 1.05]) s.box(0, y, 14.9, 82, 0.14, 0.1, '#bb8450');
  for (const x of [-33, -23, -13.5, -4.5, 6, 15, 24.5, 34]) palm(s, x, 13.4 + rnd() * 0.9, 4.6 + rnd() * 1.5, rnd);
  // 遮陽傘
  const shades = ['#ee5d5d', '#f5cf4b', '#4f9fe0', '#f28fb8', '#5fc79a'];
  for (let i = 0; i < 16; i++) {
    const x = -36 + i * 4.8 + rnd() * 2, z = i % 2 ? -12.4 - rnd() * 1.6 : 11.7 + rnd() * 0.8;
    if (Math.abs(x) < 10.5 && Math.abs(z) < 11) continue;
    s.rod([x, 0, z], [x, 2.1, z], 0.035, '#f3efe6', 5);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.283, b = ((k + 1) / 8) * 6.283;
      s.quad([x, 2.3, z], [x + Math.cos(a) * 1.15, 1.8, z + Math.sin(a) * 1.15], [x + Math.cos(b) * 1.15, 1.8, z + Math.sin(b) * 1.15], [x, 2.3, z], k % 2 ? '#fdf8ee' : shades[i % 5]);
    }
    s.box(x + 0.9, 0.03, z, 0.8, 0.03, 1.8, shades[(i + 2) % 5], { flat: true });
  }
  root.add(s.mesh(haze));
  const seats = [];
  for (let i = 0; i < 90 * Math.max(0.5, quality.crowd); i++) {
    const back = i % 3 !== 0, x = (rnd() - 0.5) * 76, z = back ? 15.8 + rnd() * 3.4 : -12.2 - rnd() * 2.6;
    seats.push({ x, y: back ? 0.3 : 0.12, z, ry: z > 0 ? Math.PI : 0, team: x < 0 ? 0 : 1, scale: 1.6 });
  }
  const crowd = buildCrowd(seats, { light: 1.02, haze });
  root.add(crowd.mesh);
  return { root, crowd, festive: [], net: { post: '#33415f', postTop: '#33415f' }, background: '#a5d2fb' };
}
