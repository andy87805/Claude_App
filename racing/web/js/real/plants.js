// 樹林、灌木與草：Cycles 預先打光的貼片，永遠面向鏡頭
import * as THREE from 'three';
import { sunDir, HAZE, FOG_DENSITY, BAKED } from './sun.js';

const VEG_K = 2.5; // 圖集的亮度倍率（和 pack.py 一致）
// [圖集, 列起點 y(px), 格高, 格寬, 視角數, 每列格數, 寬 m, 高 m]
const VEG = {
  firA: [0, 0, 640, 256, 16, 16, 7.2 * 19.6 * 256 / 640 / 7.84, 19.6], firB: [0, 640, 640, 256, 16, 16, 7.84, 19.6], firC: [0, 1280, 640, 256, 16, 16, 7.84, 19.6], firS: [0, 1920, 640, 256, 16, 16, 8.6, 14.4],
  broadA: [1, 0, 512, 512, 16, 8, 10.6, 10.6], broadB: [1, 1024, 512, 512, 16, 8, 11.4, 11.4],
  bushA: [1, 2048, 256, 512, 8, 8, 4.2, 2.1], grassA: [1, 2304, 170, 512, 8, 8, 2.4, 0.8], grassB: [1, 2474, 170, 512, 8, 8, 2.4, 0.8],
};
VEG.firA[6] = VEG.firB[6] = VEG.firC[6] = 7.2;
const ATLAS_H = [2560, 2644];

const NEAR_CH = 10, FADE = { value: new THREE.Vector2(85, 120) }; // 牆內的密草：每 20 m 一塊，只畫鏡頭附近，遠端逐漸縮短消失

function vegMaterial(tex, h, depth, near) {
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { tA: { value: tex }, uSun: { value: sunDir }, uFogC: { value: HAZE }, uFogD: { value: FOG_DENSITY }, uTime: vegTime, uFade: FADE },
    defines: { ...(depth && { DEPTH_PASS: '' }), ...(near && { NEAR_GRASS: '' }) },
    vertexShader: /* glsl */`
      attribute vec4 iA; // 位置 xyz、明暗
      attribute vec4 iB; // 寬、高、列起點、格高
      attribute vec4 iC; // 格寬、視角數、每列格數、相位
      uniform vec3 uSun; uniform float uTime; uniform vec2 uFade;
      varying vec2 vUv0, vUv1; varying float vW, vH, vShade, vDist, vPh, iGrass;
      void main() { iGrass = iB.w < 200.0 ? 1.0 : 0.0;
        #ifdef DEPTH_PASS
          vec3 toC = vec3( uSun.x, 0.0, uSun.z );
        #else
          vec3 toC = cameraPosition - iA.xyz; toC.y = 0.0;
        #endif
        toC = normalize( toC + vec3( 1e-5, 0.0, 0.0 ) );
        vec3 right = vec3( toC.z, 0.0, -toC.x );
        float f = fract( atan( toC.x, toC.z ) / 6.2831853 ) * iC.y;
        float i0 = floor( f ), i1 = mod( i0 + 1.0, iC.y ); vW = smoothstep( 0.3, 0.7, f - i0 );
        vec2 q = vec2( position.x + 0.5, position.y );
        vec2 cs = vec2( iC.x / 4096.0, iB.w / ${h.toFixed(1)} );
        vec2 c0 = vec2( mod( i0, iC.z ), floor( i0 / iC.z ) ), c1 = vec2( mod( i1, iC.z ), floor( i1 / iC.z ) );
        float y0 = iB.z / ${h.toFixed(1)};
        vec2 uv = vec2( q.x, 1.0 - q.y ) * 0.994 + 0.003;
        vUv0 = ( c0 + uv ) * cs + vec2( 0.0, y0 ); vUv1 = ( c1 + uv ) * cs + vec2( 0.0, y0 );
        vH = q.y; vShade = iA.w; vPh = iC.w;
        float sway = sin( uTime * ( 1.1 + iC.w ) + iC.w * 40.0 + iA.x * 0.2 ) * q.y * q.y * 0.012 * iB.y;
        vec3 w = iA.xyz + right * ( position.x * iB.x + sway ) + vec3( 0.0, q.y * iB.y, 0.0 );
        #ifdef NEAR_GRASS
          float gone = smoothstep( uFade.x, uFade.y, distance( cameraPosition.xz, iA.xz ) + iC.w * 12.0 );
          w = mix( w, iA.xyz, gone );
        #endif
        vec4 mv = viewMatrix * vec4( w, 1.0 ); vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tA; uniform vec3 uFogC; uniform float uFogD;
      varying vec2 vUv0, vUv1; varying float vW, vH, vShade, vDist, vPh, iGrass;
      void main() {
        vec4 a = texture2D( tA, vUv0 ), b = texture2D( tA, vUv1 );
        vec4 c = vec4( mix( a.rgb * a.a, b.rgb * b.a, vW ), mix( a.a, b.a, vW ) );
        c.rgb /= max( c.a, 1e-3 );
        #ifdef DEPTH_PASS
          if ( c.a < 0.35 ) discard; gl_FragColor = vec4( 1.0 );
        #else
          vec2 dx = dFdx( vUv0 * vec2( 4096.0, ${h.toFixed(1)} ) ), dy = dFdy( vUv0 * vec2( 4096.0, ${h.toFixed(1)} ) );
          float mip = max( 0.0, 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
          float al = c.a * ( 1.0 + mip * 0.22 );
          al = clamp( ( al - 0.42 ) / max( fwidth( al ), 0.08 ) + 0.5, 0.0, 1.0 );
          if ( al < 0.04 ) discard;
          vec3 col = c.rgb * ${(VEG_K * BAKED).toFixed(3)} * ( iGrass > 0.5 ? 2.9 : 1.3 ); if ( iGrass > 0.5 ) col *= vec3( 0.82, 1.08, 0.7 );
          col *= mix( vShade, 1.0, smoothstep( 0.05, 0.85, vH ) );           // 林子裡靠下面的部分照不到光
          col *= mix( vec3( 0.86, 0.95, 0.9 ), vec3( 1.22, 1.08, 0.88 ), vPh ); // 每棵色調略有不同
          float fg = 1.0 - exp( -uFogD * uFogD * vDist * vDist );
          gl_FragColor = vec4( mix( col, uFogC, fg ), al );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        #endif
      }`,
  });
  if (!depth) m.alphaToCoverage = true;
  return m;
}
export const vegTime = { value: 0 };

function terrainSampler(root) {
  let mesh = null;
  root.traverse((o) => { if (o.isMesh && /^Terrain/.test(o.name) && !mesh) mesh = o; });
  if (!mesh) return () => 0;
  const pos = mesh.geometry.attributes.position, v = new THREE.Vector3(), cells = new Map(), C = 10;
  let mx = Infinity, mz = Infinity;
  const P = [];
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); P.push(v.x, v.y, v.z); mx = Math.min(mx, v.x); mz = Math.min(mz, v.z); }
  const key = (i, j) => i * 10000 + j;
  for (let i = 0; i < P.length; i += 3) cells.set(key(Math.round((P[i] - mx) / C), Math.round((P[i + 2] - mz) / C)), P[i + 1]);
  return (x, z) => {
    const u = (x - mx) / C, w = (z - mz) / C, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
    const g = (p, q) => cells.get(key(p, q));
    const A = g(i, j), B = g(i + 1, j), D = g(i, j + 1), E = g(i + 1, j + 1);
    if (A === undefined || B === undefined || D === undefined || E === undefined) return null;
    return (A * (1 - a) + B * a) * (1 - b) + (D * (1 - a) + E * a) * b;
  };
}

/** keepOut：[索引, 側邊, 離牆距離] 的清單，這些地方（站票觀眾）不種樹 */
export function plantVegetation(track, root, T, quality, keepOut = []) {
  const group = new THREE.Group(); group.name = 'RealVegetation';
  let s = 777;
  const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const height = terrainSampler(root);
  // 建築物佔用的格子（4 m）：不種樹
  const occ = new Set(), v = new THREE.Vector3(), ok = (x, z) => Math.floor(x / 4) * 100000 + Math.floor(z / 4);
  root.traverse((o) => {
    if (!o.isMesh || /^(Road|Kerb|Apron|Grass|Gravel|Terrain|Mountains|Wall|Fence|Tyre|Start|Grid|Shadow)/.test(o.name) || o.isInstancedMesh) return;
    let p = o; while (p.parent && p.parent !== root) p = p.parent;
    if (/^(Road|Kerb|Apron|Grass|Gravel|Terrain|Mountains|Wall|Fence|Tyre|Start|Grid|Forest)/.test(p.name)) return;
    const b = new THREE.Box3().setFromObject(o);
    for (let x = b.min.x - 8; x <= b.max.x + 8; x += 4) for (let z = b.min.z - 8; z <= b.max.z + 8; z += 4) occ.add(ok(x, z));
  });
  // 中心線空間格：快速查最近的賽道距離
  const grid = new Map(), gk = (x, z) => Math.floor(x / 40) * 10000 + Math.floor(z / 40);
  track.center.forEach((c, i) => { if (i % 3) return; const k = gk(c.x, c.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const clear = (x, z, m) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of grid.get(gk(x + a * 40, z + b * 40)) || []) {
      const c = track.center[i], d = Math.hypot(c.x - x, c.z - z);
      if (d < Math.max(track.wallLeft[i], track.wallRight[i]) + m) return false;
    }
    return true;
  };
  for (const [i, side, d, j] of keepOut) {
    const c = track.center[i], L = track.left[i], o = (side > 0 ? track.wallLeft[i] : track.wallRight[i]) + d;
    for (const e of [-3, 0, 4]) occ.add(ok(c.x + L.x * (o + e) * side + L.z * j, c.z + L.z * (o + e) * side - L.x * j));
  }
  const CH = 200, chunks = new Map(); // 每 400 m 一塊，方便視錐剔除
  const put = (type, x, y, z, k, shade, ci) => {
    const d = VEG[type], key = d[0] + ':' + ci;
    if (!chunks.has(key)) chunks.set(key, { atlas: d[0], A: [], B: [], C: [], box: new THREE.Box3() });
    const c = chunks.get(key), w = d[6] * k, h = d[7] * k;
    c.A.push(x, y, z, shade); c.B.push(w, h, d[1], d[2]); c.C.push(d[3], d[4], d[5], R());
    c.box.expandByPoint(v.set(x - w / 2, y, z - w / 2)); c.box.expandByPoint(v.set(x + w / 2, y + h, z + w / 2));
  };
  const n = track.count, dens = [0.45, 0.8, 1][quality];
  const wave = (i, a, b) => 0.5 + 0.25 * Math.sin(i / n * 6.2831853 * a + b) + 0.25 * Math.sin(i / n * 6.2831853 * (a * 2 + 1) + b * 2.3);
  for (let i = 0; i < n; i++) {
    const c = track.center[i], L = track.left[i], ci = Math.floor(i / CH);
    for (const side of [1, -1]) {
      const wall = side > 0 ? track.wallLeft[i] : track.wallRight[i];
      const at = (d, j = 0) => { const f = track.left[i]; return [c.x + L.x * d * side + f.z * j, c.z + L.z * d * side - f.x * j]; };
      // 開闊的賽道：只有一段一段有樹林
      const cover = track.treeCover >= 1 ? 1 : Math.min(1, Math.max(0, (wave(i, 3, side * 2.1 + 0.7) - 0.5) * 5 + track.treeCover * 2 - 0.5));
      const forest = wave(i, 5, side * 1.7 + 1), broad = wave(i, 9, side * 0.9 + 4);
      // 樹林：靠外側越密越高，前緣用闊葉樹與灌木收邊
      const depthN = Math.round(((1.6 + 3.2 * forest) * dens + R() * 0.8) * cover);
      for (let k = 0; k < depthN; k++) {
        const d = wall + 4 + (forest > 0.45 ? 1 : 9) + 48 * R() ** 1.3, [x, z] = at(d, (R() - 0.5) * 2);
        if (occ.has(ok(x, z)) || !clear(x, z, 6)) continue;
        const y = height(x, z); if (y === null) continue;
        const edge = d - wall < 18, r = R();
        const t = edge && r < 0.25 + broad * 0.45 ? (R() < 0.6 ? 'broadA' : 'broadB') : ['firA', 'firB', 'firC', 'firS', 'firA', 'firS'][Math.floor(R() * 6)];
        put(t, x, y - 0.15 - (t[0] === 'b' ? R() * 1.5 : 0), z, (0.8 + R() * 0.5) * (t === 'firA' ? 0.95 : 1), edge ? 0.6 : 0.22, ci);
      }
      // 林緣灌木：闊葉樹「種低一點」就是濃密的矮叢
      for (let k = 0; k < 2; k++) if (R() < 0.8 * dens * (0.15 + 0.85 * cover)) {
        const d = wall + 3 + R() * (k ? 26 : 7), [x, z] = at(d, R() * 2);
        if (!occ.has(ok(x, z)) && clear(x, z, 4)) { const y = height(x, z); if (y !== null) { const t = R() < 0.6 ? 'broadA' : 'broadB', k = 0.45 + R() * 0.3; put(t, x, y - VEG[t][7] * k * (0.36 + R() * 0.12), z, k, 0.8, ci); } }
      }
      if (R() < 0.35 * dens) { const [x, z] = at(wall + 3 + R() * 6, R() * 2); if (!occ.has(ok(x, z)) && clear(x, z, 2)) { const y = height(x, z); if (y !== null) put('bushA', x, y - 0.1, z, 0.8 + R() * 0.7, 0.9, ci); } }
      // 牆外高草
      for (let k = 0; k < 2; k++) { const [x, z] = at(wall + 1.6 + R() * 5, R() * 2); if (!occ.has(ok(x, z)) && clear(x, z, 1)) { const y = height(x, z); if (y !== null) put(R() < 0.55 ? 'grassA' : 'grassB', x, y - 0.03, z, 1.1 + R() * 0.9, 0.9, ci); } }
      // 牆內：牆腳與草皮上零星的長草（碎石區不種）
      const gravel = wall > track.halfWidth + 13, mi = 'near' + Math.floor(i / NEAR_CH);
      if (!gravel) {
        const tb = Math.tan(track.bank[i]), a0 = track.halfWidth + 3.4, span = wall - a0 - 0.2;
        if (span > 0.5) for (let k = 0, m = Math.round([5, 9, 14][quality] * Math.min(span, 9)); k < m; k++) {
          const u = R(), foot = R() < 0.16, d = foot ? wall - 0.15 - R() * 0.45 : a0 + u * span, big = R() < 0.05, [x, z] = at(d, (R() - 0.5) * 5);
          put(R() < 0.75 ? 'grassA' : 'grassB', x, c.y - d * side * tb - 0.03, z, foot ? 0.3 + R() * 0.34 : big ? 0.3 + R() * 0.14 : 0.13 + R() ** 2 * 0.2, 1, mi);
        }
      }
    }
  }
  // 遠處山坡：原本稀疏的 900 棵樹，每個點長成一小叢
  track.trees.forEach((t, q) => {
    const m = [3, 7, 9][quality];
    for (let k = 0; k < m; k++) {
      const x = t.pos.x + (R() - 0.5) * 34, z = t.pos.z + (R() - 0.5) * 34;
      if (occ.has(ok(x, z)) || !clear(x, z, 12)) continue;
      const y = height(x, z); if (y === null) continue;
      put(['firA', 'firB', 'firC', 'firS', 'firA'][Math.floor(R() * 5)], x, y - 0.3, z, 0.8 + R() * 0.5, 0.35, 'far' + (Math.floor(x / 800) * 100 + Math.floor(z / 800)));
    }
  });
  const mat = [vegMaterial(T.trees1, ATLAS_H[0]), vegMaterial(T.trees2, ATLAS_H[1])], nearMat = vegMaterial(T.trees2, ATLAS_H[1], false, true), nearChunks = [], dep = [vegMaterial(T.trees1, ATLAS_H[0], true), vegMaterial(T.trees2, ATLAS_H[1], true)];
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const blob = []; let count = 0;
  for (const [key, c] of chunks) {
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    for (const [nm, a] of [['iA', c.A], ['iB', c.B], ['iC', c.C]]) g.setAttribute(nm, new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
    g.instanceCount = c.A.length / 4; count += g.instanceCount;
    g.boundingBox = c.box; g.boundingSphere = c.box.getBoundingSphere(new THREE.Sphere());
    const near = /near/.test(key), m = new THREE.Mesh(g, near ? nearMat : mat[c.atlas]); m.customDepthMaterial = dep[c.atlas]; m.castShadow = quality > 0 && !/far|near/.test(key);
    if (near) nearChunks.push([m, g.boundingSphere]); m.matrixAutoUpdate = false; m.name = 'Veg' + key;
    group.add(m);
    for (let i = 0; i < c.A.length; i += 4) if (c.B[i + 1] > 4) blob.push(c.A[i], c.A[i + 1], c.A[i + 2], c.B[i] * 0.62);
  }
  // 樹下的陰影（陰影貼圖範圍以外也要有），往背光方向偏
  {
    const n0 = 32, d = new Uint8Array(n0 * n0 * 4);
    for (let y = 0; y < n0; y++) for (let x = 0; x < n0; x++) { const r = Math.hypot((x + 0.5) / n0 * 2 - 1, (y + 0.5) / n0 * 2 - 1); d[(y * n0 + x) * 4 + 3] = 255 * Math.max(0, 1 - r) ** 1.3; }
    const t = new THREE.DataTexture(d, n0, n0); t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, color: 0x070a03, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), blob.length / 4);
    const m = new THREE.Matrix4(), nrm = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), P = new THREE.Vector3();
    for (let i = 0; i < blob.length; i += 4) {
      const r = blob[i + 3], x = blob[i] - sunDir.x * r * 0.7, z = blob[i + 2] - sunDir.z * r * 0.7;
      const y = height(x, z) ?? blob[i + 1], hx = height(x + 3, z) ?? y, hz = height(x, z + 3) ?? y;
      nrm.set(-(hx - y) / 3, 1, -(hz - y) / 3).normalize(); q.setFromUnitVectors(up, nrm);
      inst.setMatrixAt(i / 4, m.compose(P.set(x, y + 0.12, z), q, S.set(r * 2.2, 1, r * 2.2)));
    }
    inst.name = 'VegShade'; inst.frustumCulled = false; inst.renderOrder = -1; group.add(inst);
  }
  FADE.value.set(...[[45, 65], [70, 100], [85, 120]][quality]);
  group.userData.update = (cam) => { for (const [m, s] of nearChunks) m.visible = s.center.distanceTo(cam) - s.radius < FADE.value.y; };
  group.userData.height = height;
  group.userData.count = count;
  return group;
}
