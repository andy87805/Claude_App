// 雨夜的暖色燈光：看台屋簷下的燈管、維修區車庫與窗戶。燈管照在看台、觀眾身上用算式算（線光源），不必多開幾十盞燈
import * as THREE from 'three';

export const MAX_WARM = 8;
export const WARM_COLOR = [1.0, 0.63, 0.33];
const many = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, -1e4, 0, 0));
/** 燈管兩端（a.w 是強度，0 = 沒有）；warmPoint 是離主角最近的兩段，水霧染色與點光源用 */
export const warmA = { value: many(MAX_WARM) }, warmB = { value: many(MAX_WARM) }, warmPoint = { value: many(2) };

export const WARM_GLSL = /* glsl */`
  uniform vec4 uWarmA[ ${MAX_WARM} ], uWarmB[ ${MAX_WARM} ];
  vec3 warmLight( vec3 p, vec3 n ) {
    float e = 0.0;
    for ( int i = 0; i < ${MAX_WARM}; i ++ ) {
      vec3 a = uWarmA[ i ].xyz, ab = uWarmB[ i ].xyz - a, l = a + ab * clamp( dot( p - a, ab ) / max( dot( ab, ab ), 1e-3 ), 0.0, 1.0 ) - p;
      float d = length( l ); if ( d > 46.0 ) continue;
      e += uWarmA[ i ].w * ( 0.28 + 0.72 * max( dot( n, l / max( d, 0.01 ) ), 0.0 ) ) / ( d + 1.5 ) * smoothstep( 46.0, 14.0, d );
    }
    return vec3( ${WARM_COLOR.join(', ')} ) * e;
  }`;

/** 每座看台屋簷前緣的線段。從屋頂網格的頂點找長軸；前緣是比較高的那一側 */
export function standLines(root) {
  const out = [];
  root.updateMatrixWorld(true);
  for (const o of root.children) {
    if (!/^Grandstand/.test(o.name)) continue;
    const pts = [], v = new THREE.Vector3();
    o.traverse((m) => {
      if (!m.isMesh || !/^Roof/.test(m.material.name)) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).clone());
    });
    if (pts.length < 4) continue;
    const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length);
    let xx = 0, xz = 0, zz = 0;
    for (const p of pts) { const x = p.x - c.x, z = p.z - c.z; xx += x * x; xz += x * z; zz += z * z; }
    const a = 0.5 * Math.atan2(2 * xz, xx - zz), u = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), w = new THREE.Vector3(-u.z, 0, u.x);
    let lo = Infinity, hi = -Infinity, top = pts[0], w0 = Infinity, w1 = -Infinity;
    for (const p of pts) { const s = p.clone().sub(c), k = s.dot(u), d = s.dot(w); lo = Math.min(lo, k); hi = Math.max(hi, k); w0 = Math.min(w0, d); w1 = Math.max(w1, d); if (p.y > top.y) top = p; }
    const side = Math.abs(top.clone().sub(c).dot(w) - w1) < Math.abs(top.clone().sub(c).dot(w) - w0) ? 1 : -1, edge = side > 0 ? w1 : -w0;
    const at = (k) => new THREE.Vector3(c.x, top.y - 1.0, c.z).addScaledVector(u, k).addScaledVector(w, side * (edge - 1.6));
    out.push({ a: at(lo + 1.5), b: at(hi - 1.5), out: w.clone().multiplyScalar(side), power: 6.5 });
  }
  return out;
}

/** 材質加上暖光；看台、維修區用自己的一份，其他地方的混凝土不受影響 */
function warmMaterial(m) {
  const c = m.clone();
  c.defines = { ...m.defines }; // clone() 不會帶過來
  c.name = m.name; // topName 等處靠名稱辨認
  c.onBeforeCompile = (s, r) => {
    m.onBeforeCompile(s, r);
    s.uniforms.uWarmA = warmA; s.uniforms.uWarmB = warmB;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWarmP, vWarmN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWarmP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWarmN = mat3( modelMatrix ) * objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWarmP, vWarmN;\n' + WARM_GLSL)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${/^Glass/.test(m.name) ? `// 有人在的房間亮著，每格窗戶亮度不同
        { float h = abs( vWarmN.x ) > abs( vWarmN.z ) ? vWarmP.z : vWarmP.x; vec2 k = floor( vec2( h / 4.8, vWarmP.y / 3.2 ) ); float r = fract( sin( dot( k, vec2( 12.99, 78.23 ) ) ) * 43758.5 );
          float mull = smoothstep( 0.0, 0.05, abs( fract( h / 2.4 ) - 0.5 ) ); totalEmissiveRadiance += vec3( 1.0, 0.60, 0.29 ) * ( r > 0.28 ? 0.25 + 0.75 * fract( r * 7.0 ) : 0.02 ) * mull * 0.9; }`
          : 'totalEmissiveRadiance += diffuseColor.rgb * warmLight( vWarmP, normalize( vWarmN ) * ( gl_FrontFacing ? 1.0 : -1.0 ) );'}`);
  };
  c.customProgramCacheKey = () => m.customProgramCacheKey() + '-warm' + (/^Glass/.test(m.name) ? 'g' : '');
  return c;
}

/** 要在 mergeStands 之前呼叫。回傳 { group, update(focus), setQuality(q) } */
export function buildWarm(root, mats, lines, halo) {
  const copies = new Map(), segs = lines.map((l) => ({ ...l }));
  const pit = root.children.find((o) => /^PitComplex/.test(o.name));
  for (const o of root.children) {
    if (!/^(Grandstand|PitComplex)/.test(o.name)) continue;
    o.traverse((m) => {
      if (!m.isMesh || !m.material.isMeshStandardMaterial || m.material.emissiveMap) return;
      const n = m.material.name.split('.')[0];
      if (n === 'GarageLight' || n === 'AdBoard') return;
      if (!copies.has(m.material)) { const c = warmMaterial(m.material); copies.set(m.material, c); mats['Warm_' + n] = c; } // 放進 mats：之後統一指定環境貼圖
      m.material = copies.get(m.material);
    });
  }
  if (mats.GarageLight) { mats.GarageLight.emissive.setRGB(1, 0.80, 0.56); mats.GarageLight.emissiveIntensity = 5; }
  if (pit) { // 車庫裡的燈：一條線穿過所有車庫
    const pts = [], v = new THREE.Vector3();
    pit.traverse((m) => { if (m.isMesh && /^GarageLight/.test(m.material.name)) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).clone()); } });
    if (pts.length) {
      const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length); let far = pts[0];
      for (const p of pts) if (p.distanceTo(c) > far.distanceTo(c)) far = p;
      const d = far.clone().sub(c).setY(0); segs.push({ a: c.clone().sub(d), b: c.clone().add(d), power: 4, garage: true, out: new THREE.Vector3() });
    }
  }
  segs.slice(0, MAX_WARM).forEach((s, i) => { warmA.value[i].set(s.a.x, s.a.y, s.a.z, s.power); warmB.value[i].set(s.b.x, s.b.y, s.b.z, 0); });
  // 燈管：每 3 公尺一支，加上光暈
  const spots = [];
  for (const s of segs) if (!s.garage) { const n = Math.round(s.a.distanceTo(s.b) / 3); for (let i = 0; i <= n; i++) spots.push([s.a.clone().lerp(s.b, i / n), s]); }
  const group = new THREE.Group(); group.name = 'WarmLights';
  if (spots.length) {
    const tube = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.09, 0.22), new THREE.MeshBasicMaterial({ color: new THREE.Color(...WARM_COLOR).multiplyScalar(13) }), spots.length), o = new THREE.Object3D();
    spots.forEach(([p, s], i) => { o.position.copy(p); o.lookAt(p.x + s.out.x, p.y, p.z + s.out.z); o.updateMatrix(); tube.setMatrixAt(i, o.matrix); });
    group.add(tube, halo(spots.filter((_, i) => i % 2 === 0).map(([p]) => p), WARM_COLOR, 0.42));
  }
  const lights = [0, 1].map(() => { const l = new THREE.PointLight(new THREE.Color(...WARM_COLOR), 0, 0, 2); group.add(l); return l; });
  let used = 2; const near = new THREE.Vector3(), line = new THREE.Line3();
  const stands = segs.filter((s) => !s.garage);
  return {
    group, segs,
    setQuality(q) { used = q; lights.forEach((l, i) => { l.visible = i < used; }); },
    /** 兩盞暖色點光源跟著主角走：放在最近的看台燈管上，照亮路面、車身與水霧 */
    update(focus) {
      const c = stands.map((s) => { line.set(s.a, s.b).closestPointToPoint(focus, true, near); return { s, p: near.clone(), d: near.distanceTo(focus) }; }).sort((a, b) => a.d - b.d);
      for (let i = 0; i < 2; i++) {
        const k = c[i], w = warmPoint.value[i];
        if (!k) { w.w = 0; lights[i].intensity = 0; continue; }
        w.set(k.p.x + k.s.out.x * 5, k.p.y - 1.5, k.p.z + k.s.out.z * 5, 900 * THREE.MathUtils.smoothstep(-k.d, -150, -60));
        lights[i].position.set(w.x, w.y, w.z); lights[i].intensity = i < used ? w.w : 0;
      }
    },
  };
}
