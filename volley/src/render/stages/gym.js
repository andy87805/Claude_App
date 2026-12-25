// 校園體育館：淺色木地板、灰白牆、兩側看台
import * as THREE from 'three';
import { abs, float, max, mix, positionWorld, smoothstep, step, texture, vec2 } from 'three/tsl';
import { Solid, rgb, random, canvasTexture, courtLines, floorMesh, shadowCatcher, noiseTexture, buildCrowd, hazed } from './kit.js';

const X = 28, Z = 14.8, WALL_Z = 24.5, ROOF = 13.5, STAND = 23; // 牆、看台起點、看台半長：從原作畫面用球場線量的

const TONES = {
  red: { accent: '#c94a4c', pale: '#dc9a95', post: '#cf4a4a' },
  blue: { accent: '#4a6fc4', pale: '#93a9dc', post: '#4c87d9' },
  green: { accent: '#58735b', pale: '#93bd98', post: '#5fae72' },
  gold: { accent: '#c9a03c', pale: '#e8d28c', post: '#cf4a4a' },
};

/** @param tone 座椅與場邊色帶的顏色 */
export function buildGymStage(quality, tone = 'red') {
  const root = new THREE.Group(), { accent: ACCENT, pale: PALE, post } = TONES[tone];
  const haze = { color: '#ebe8e6', near: 20, far: 80, max: 0.36 }; // 燈光很亮，遠處泛白
  const planks = canvasTexture(1024, 512, (g, w, h) => {
    const rnd = random(31), rows = 32;
    for (let r = 0; r < rows; r++) for (let x = -rnd() * 260; x < w;) {
      const len = 170 + rnd() * 260, k = rnd();
      g.fillStyle = `hsl(${29 + k * 4} ${50 + k * 8}% ${72 + (rnd() - 0.5) * 6}%)`;
      g.fillRect(x, (r * h) / rows, len, h / rows);
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(150,95,50,${0.03 + rnd() * 0.05})`; g.fillRect(x + rnd() * len * 0.5, (r + rnd()) * (h / rows), len * 0.5, 1); }
      x += len;
    }
  }, true);
  const p = positionWorld.xz, ax = abs(p.x), az = abs(p.y);
  const { line } = courtLines();
  let col = texture(planks, vec2(p.x.div(12.8), p.y.div(3.2))).rgb;
  const box = max(ax.sub(20.5), az.sub(11.5)); // 場外的色帶
  col = mix(col, rgb(PALE), step(0, box).mul(step(box, 2.1)).mul(0.92));
  col = mix(col, rgb('#ffffff'), line);
  // 天花板燈落在亮光漆上的柔光
  const sheen = texture(noiseTexture(), p.div(vec2(26, 9))).r;
  col = col.add(smoothstep(0.52, 0.78, sheen).mul(0.09)).mul(mix(float(1), float(0.88), smoothstep(9, 16, az)));
  root.add(floorMesh(X * 2 + 4, WALL_Z * 2, hazed(col, haze)), shadowCatcher('#8a4a1e', 0.42));

  const s = new Solid([-0.3, 0.9, 0.3], 0.86), rnd = random(3);
  const wallCol = (x, y) => new THREE.Color('#bdbcb8').lerp(new THREE.Color('#e2e1de'), Math.min(1, y / 9));
  for (const k of [-1, 1]) {
    // 兩端的牆：柱子、防撞墊、門
    s.quad([k * X, 0, -WALL_Z], [k * X, 0, WALL_Z], [k * X, ROOF, WALL_Z], [k * X, ROOF, -WALL_Z], wallCol, { flat: true });
    for (const z of [-19, -10, 10, 19]) s.box(k * (X - 0.25), ROOF / 2, z, 0.5, ROOF, 1.3, wallCol);
    s.box(k * (X - 0.06), 2.72, 0, 0.12, 0.13, WALL_Z * 2, ACCENT, { flat: true });
    for (let z = -6; z < 6; z += 1) s.box(k * (X - 0.09), 1.05, z + 0.5, 0.18, 2.1, 0.97, ACCENT);
    for (const z of [-7.8, 7.8]) {
      s.box(k * (X - 0.05), 1.2, z, 0.12, 2.4, 1.9, '#c9ab86', { flat: true });
      for (const o of [-0.45, 0.45]) { s.box(k * (X - 0.12), 1.16, z + o, 0.1, 2.25, 0.84, '#dcbf99'); s.box(k * (X - 0.18), 1.55, z + o * 0.72, 0.06, 0.75, 0.2, '#4a5058', { flat: true }); }
      s.box(k * (X - 0.12), 2.6, z, 0.1, 0.18, 0.5, '#7fce8e', { flat: true });
    }
    // 看台
    s.quad([-X, 0, k * WALL_Z], [X, 0, k * WALL_Z], [X, ROOF, k * WALL_Z], [-X, ROOF, k * WALL_Z], wallCol, { flat: true });
  }
  const seats = [], ROWS = 9;
  for (const k of [-1, 1]) for (let r = 0; r < ROWS; r++) {
    const z = Z + r * 0.92, y = 0.45 + r * 0.46;
    s.box(0, y / 2, k * (z + 0.46), STAND * 2, y, 0.92, r % 2 ? '#6d6a6a' : '#777474');
    for (let x = 0.5 - STAND; x < STAND - 0.5; x += 0.5) {
      const aisle = Math.abs(x + 0.25) < 0.6 || Math.abs(Math.abs(x + 0.25) - 11.5) < 0.6;
      if (aisle) continue;
      s.box(x + 0.25, y + 0.09, k * (z + 0.42), 0.45, 0.16, 0.5, ACCENT);
      s.box(x + 0.25, y + 0.27, k * (z + 0.68), 0.45, 0.34, 0.08, ACCENT);
      if (rnd() < quality.crowd) seats.push({ x: x + 0.25, y: y + 0.18, z: k * (z + 0.42), ry: k > 0 ? Math.PI : 0, team: x < 0 ? 0 : 1, scale: 1.0 });
    }
  }
  for (const k of [-1, 1]) for (const x of [-STAND, -11.5, 0, 11.5, STAND]) for (let r = 0; r < ROWS; r += 3) {
    const z = k * (Z + r * 0.92 + 0.3), y = 0.45 + r * 0.46;
    s.rod([x - 0.3, y, z], [x - 0.3, y + 0.85, z], 0.03, '#3c3f45', 5); s.rod([x - 0.3, y + 0.85, z], [x + 0.3, y + 0.85, z], 0.03, '#3c3f45', 5); s.rod([x + 0.3, y, z], [x + 0.3, y + 0.85, z], 0.03, '#3c3f45', 5);
  }

  // 屋頂：桁架、風管、方形燈
  s.quad([-X, ROOF, -WALL_Z], [X, ROOF, -WALL_Z], [X, ROOF, WALL_Z], [-X, ROOF, WALL_Z], '#c4c3c0', { flat: true });
  for (let x = -25.6; x <= 25.6; x += 6.4) {
    s.box(x, ROOF - 0.15, 0, 0.18, 0.18, WALL_Z * 2, '#b0afac', { flat: true }); s.box(x, ROOF - 1.3, 0, 0.16, 0.16, WALL_Z * 2, '#aeadaa', { flat: true });
    for (let z = -24; z < 24; z += 3) { s.rod([x, ROOF - 1.3, z], [x, ROOF - 0.15, z + 1.5], 0.045, '#b3b2af', 4); s.rod([x, ROOF - 0.15, z + 1.5], [x, ROOF - 1.3, z + 3], 0.045, '#b3b2af', 4); }
  }
  for (const z of [-12, 12]) { s.rod([-X, ROOF - 2.1, z], [X, ROOF - 2.1, z], 0.42, '#8e8d8b', 12); for (let x = -25; x <= 25; x += 5) s.box(x, ROOF - 2.1, z, 0.5, 1.02, 1.02, '#7c7b79'); }
  for (let x = -23; x <= 23; x += 5.75) for (const z of [-18, -7, 0, 7, 18]) { s.box(x, ROOF - 1.5, z, 0.8, 0.1, 1.5, '#9a9996'); s.box(x, ROOF - 1.56, z, 0.7, 0.03, 1.38, '#fffef4', { flat: true }); }
  root.add(s.mesh(haze));

  const crowd = buildCrowd(seats, { light: 0.5, haze });
  root.add(crowd.mesh);
  return { root, crowd, festive: [crowd.mesh], net: { post, postTop: '#b9c0c6' }, background: '#c9c8c5' };
}
