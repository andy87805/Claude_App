// 天空、月球、虛空：只有場地線和一片背景的場景
import * as THREE from 'three';
import { abs, dot, float, floor, fract, max, mix, normalize, positionLocal, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { Solid, rgb, random, courtLines, floorMesh, shadowCatcher, noiseTexture, hazed, skyDome, clouds } from './kit.js';

export function buildSkyStage() {
  const root = new THREE.Group(), haze = { color: '#8ec1fb', near: 24, far: 90 };
  root.add(skyDome({ top: '#6fa8f8', bottom: '#8ec1fb', amount: 0.5 }));
  const p = positionWorld.xz;
  const c = clouds(p, 0.6, 0.032), under = clouds(p.add(vec2(0.5, 0.9)), 0.5, 0.032);
  let col = mix(rgb('#5b8ff0'), rgb('#7fb2fb'), smoothstep(0, 34, p.length()));
  col = mix(col, mix(rgb('#c3d0f3'), rgb('#eef2fd'), under), c);
  const { line } = courtLines(false, 0.035);
  col = mix(hazed(col, haze), rgb('#ffffff'), line);
  root.add(floorMesh(240, 240, col), shadowCatcher('#2a4fb0', 0.55));
  return { root, crowd: null, festive: [], net: { post: '#ffffff', postTop: '#ffffff' }, background: '#8ec1fb' };
}

export function buildMoonStage() {
  const root = new THREE.Group();
  const stars = (col, d) => {
    // 星雲：兩層雜訊；星星：把方向切成格子，每格最多一顆
    const n = noiseTexture(), q = vec2(d.x.add(d.y.mul(1.2)), d.z.sub(d.y.mul(0.9)));
    const a = texture(n, q.mul(0.55)).r, b = texture(n, q.mul(1.1).add(0.37)).r;
    let c = mix(vec3(0.003, 0.004, 0.014), rgb('#3a1f78'), smoothstep(0.5, 0.75, a).mul(0.75));
    c = mix(c, rgb('#23409c'), smoothstep(0.52, 0.72, b).mul(0.45));
    c = c.add(rgb('#8a3fa8').mul(smoothstep(0.62, 0.8, a.mul(b).mul(2))).mul(0.25));
    const g = d.mul(46), id = floor(g), f = fract(g).sub(0.5);
    const h = fract(dot(id, vec3(0.1271, 0.3117, 0.7457)).sin().mul(4375.85));
    const star = smoothstep(0.17, 0.05, f.length()).mul(step(0.93, h)).mul(fract(h.mul(97)).mul(0.8).add(0.3));
    return c.add(star);
  };
  root.add(skyDome({ top: '#05070f', bottom: '#05070f', amount: 0, extra: stars }));
  const p = positionWorld.xz, n = noiseTexture();
  const big = texture(n, p.mul(0.045)).r, mid = texture(n, p.mul(0.16)).g, small = texture(n, p.mul(0.6)).g;
  let col = mix(rgb('#92929d'), rgb('#b8b8c1'), smoothstep(0.3, 0.7, big.mul(0.6).add(mid.mul(0.4))));
  col = col.mul(mix(float(0.94), float(1.04), smoothstep(0.35, 0.65, small)));
  col = mix(col, rgb('#74747f'), smoothstep(0.36, 0.26, mid).mul(0.6));
  col = col.mul(smoothstep(72, 26, p.length()).mul(0.75).add(0.25));
  const { line } = courtLines(false, 0.035);
  col = mix(col, rgb('#ffffff'), line);
  root.add(floorMesh(150, 150, col), shadowCatcher('#0c0c18', 0.62));
  const s = new Solid([-0.42, 0.8, 0.42], 0.4), rnd = random(37);
  for (let i = 0; i < 46; i++) { // 石頭
    const a = rnd() * 6.283, r = 17 + rnd() * 34, k = 0.2 + rnd() * rnd() * 2.2;
    s.add(new THREE.IcosahedronGeometry(k, 0), '#8d8d98', { at: [Math.cos(a) * r, k * 0.2, Math.sin(a) * r], turn: [rnd() * 3, rnd() * 3, 0] });
  }
  root.add(s.mesh());
  return { root, crowd: null, festive: [], net: { post: '#e9ebf2', postTop: '#e9ebf2', cord: '#2b2f3c' }, background: '#05070f' };
}

export function buildVoidStage(dark) {
  const root = new THREE.Group();
  const C = dark
    ? { top: '#0f1a3f', bottom: '#1b2c63', a: '#1a2a5c', b: '#22356f', line: '#7fb4ff', block: '#2b4185', shadow: '#02061c', post: '#5f86d8', cord: '#8fb0ee' }
    : { top: '#dfeaf7', bottom: '#f2f7fd', a: '#f1f5fb', b: '#dfe8f4', line: '#a9c6ea', block: '#eaf1f9', shadow: '#5b7294', post: '#b4c9e4', cord: '#7f95b5' };
  const haze = { color: C.bottom, near: 18, far: 60 };
  root.add(skyDome({ top: C.top, bottom: C.bottom, amount: 0 }));
  const p = positionWorld.xz, cell = floor(p.x.div(1.5)).add(floor(p.y.div(1.5))).div(2);
  let col = mix(rgb(C.a), rgb(C.b), step(0.25, fract(cell)));
  const { line } = courtLines(false, 0.03);
  col = mix(hazed(col, haze), rgb(C.line), line);
  root.add(floorMesh(200, 200, col), shadowCatcher(C.shadow, 0.42));
  const s = new Solid([-0.3, 0.9, 0.3], 0.84), rnd = random(43);
  for (let i = 0; i < 90; i++) { // 飄在遠處的方塊
    const a = rnd() * 6.283, r = 22 + rnd() * 30, k = 0.3 + rnd() * 1.1;
    s.box(0, 0, 0, k, k, k, C.block, { at: [Math.cos(a) * r, 5 + rnd() * 17, Math.sin(a) * r], turn: [rnd() * 3, rnd() * 3, rnd()] });
  }
  root.add(s.mesh(haze));
  const globe = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(5, 14, 10)), new THREE.LineBasicMaterial({ color: C.line, transparent: true, opacity: 0.5 }));
  globe.position.set(24, 9, -26);
  root.add(globe);
  return { root, crowd: null, festive: [], net: { post: C.post, postTop: C.post, tape: dark ? '#cfe0ff' : '#ffffff', cord: C.cord }, background: C.bottom };
}
