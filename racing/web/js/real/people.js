// 觀眾、維修人員與賽道人員：8 個角度的貼片（tools/real/bake_people.py），底色與法線分開，太陽光即時計算
import * as THREE from 'three';
import { BANK_DEPTH, bankHeight, planBanks } from '../trackplan.js';
import { sunDir, SUN_INTENSITY, SUN_COLOR, HAZE, FOG_DENSITY, RAIN } from './sun.js';
import { warmA, warmB, WARM_GLSL } from './warm.js';

// 種類順序和 bake_people.py 一致
export const KIND = { seated: [0, 14], standing: [14, 20], photo: 17, marshal: [20, 22], crew: [22, 24], emptySeat: 24 };
const COLS = 16, ROWS = 13, CELL_W = 1.5, CELL_H = 2.0;
// 上衣顏色（線性）：看台上以白、灰、黑、深藍為主，夾雜車隊色
const SHIRTS = [[.62, .61, .58], [.55, .54, .52], [.30, .30, .31], [.035, .036, .04], [.05, .05, .055], [.022, .035, .085], [.03, .05, .12], [.62, .60, .55],
  [.38, .035, .025], [.55, .16, .02], [.12, .22, .38], [.05, .13, .07], [.45, .36, .14], [.33, .12, .14], [.14, .14, .15], [.02, .02, .024]];

function material(T) {
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { tD: { value: T.people_d }, tN: { value: T.people_n }, uSun: { value: sunDir }, uSunC: { value: new THREE.Color(...SUN_COLOR).multiplyScalar(SUN_INTENSITY / Math.PI) },
      uFogC: { value: HAZE }, uFogD: { value: FOG_DENSITY }, ...(RAIN ? { uWarmA: warmA, uWarmB: warmB } : {}) },
    vertexShader: /* glsl */`
      ${RAIN ? WARM_GLSL : ''} varying vec3 vWarm;
      attribute vec4 iP; // 位置、面向角度
      attribute vec4 iK; // 種類、有沒有曬到太陽、比例、左右翻轉
      attribute vec3 iT; // 上衣顏色
      uniform vec3 uSun; varying vec2 vA, vB; varying float vW, vLit, vDist; varying vec3 vTint, vSunL;
      vec2 cell( float v, vec2 q ) { float n = iK.x * 8.0 + mod( v, 8.0 ); return ( vec2( mod( n, ${COLS}.0 ), floor( n / ${COLS}.0 ) ) + vec2( q.x, 1.0 - q.y ) * 0.98 + 0.01 ) / vec2( ${COLS}.0, ${ROWS}.0 ); }
      void main() {
        vec3 toC = cameraPosition - iP.xyz; toC.y = 0.0; toC = normalize( toC + vec3( 1e-5, 0.0, 0.0 ) );
        vec3 right = vec3( toC.z, 0.0, -toC.x );
        float f = fract( ( atan( -toC.z, toC.x ) - iP.w ) / 6.2831853 * iK.w + 1.0 ) * 8.0, i0 = floor( f );
        vW = smoothstep( 0.42, 0.58, f - i0 );
        vec2 q = vec2( 0.5 + position.x * iK.w, position.y ); vA = cell( i0, q ); vB = cell( i0 + 1.0, q );
        vWarm = ${RAIN ? 'warmLight( iP.xyz + vec3( 0.0, 1.0, 0.0 ), normalize( vec3( cos( iP.w ), 0.9, - sin( iP.w ) ) ) )' : 'vec3( 0.0 )'};
        vLit = iK.y; vTint = iT; vSunL = vec3( dot( uSun, right ) * iK.w, uSun.y, dot( uSun, toC ) );
        vec3 w = iP.xyz + ( right * position.x * ${CELL_W} + vec3( 0.0, position.y * ${CELL_H.toFixed(1)}, 0.0 ) ) * iK.z;
        vec4 mv = viewMatrix * vec4( w, 1.0 ); vDist = -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tD, tN; uniform vec3 uSunC, uFogC; uniform float uFogD;
      varying vec2 vA, vB; varying float vW, vLit, vDist; varying vec3 vTint, vSunL, vWarm;
      void main() {
        vec4 a = texture2D( tD, vA ), b = texture2D( tD, vB ), c = vec4( mix( a.rgb * a.a, b.rgb * b.a, vW ), mix( a.a, b.a, vW ) );
        c.rgb /= max( c.a, 1e-3 );
        vec2 px = fwidth( vA * vec2( 1536.0, 1664.0 ) ); float al = c.a * ( 1.0 + 0.2 * max( 0.0, log2( max( px.x, px.y ) ) ) );
        al = clamp( ( al - 0.42 ) / max( fwidth( al ), 0.08 ) + 0.5, 0.0, 1.0 ); if ( al < 0.04 ) discard;
        vec3 t = mix( texture2D( tN, vA ).rgb, texture2D( tN, vB ).rgb, vW );
        vec3 n = vec3( t.xy * 2.0 - 1.0, 0.0 ); n.z = sqrt( max( 0.0, 1.0 - dot( n.xy, n.xy ) ) );
        vec3 alb = c.rgb * mix( vec3( 1.0 ), vTint / 0.62, smoothstep( 0.3, 0.7, t.b ) );
        vec3 amb = mix( vec3( 0.16, 0.155, 0.13 ), vec3( 0.62, 0.72, 0.88 ), n.y * 0.5 + 0.5 ) * mix( 0.62, 1.0, vLit )${RAIN ? ' * 0.16' : ''};
        vec3 col = alb * ( amb + vWarm * ( 0.55 + 0.45 * n.y ) + uSunC * max( dot( n, vSunL ), 0.0 ) * vLit );
        float fg = 1.0 - exp( -uFogD * uFogD * vDist * vDist );
        gl_FragColor = vec4( mix( col, uFogC, fg ), al );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  m.alphaToCoverage = true;
  return m;
}

/** 彎道外側的觀眾土坡（和地形同一種草地材質） */
export function buildBanks(track, height, material) {
  const pos = [], idx = [];
  for (const { mid, half, side } of planBanks(track)) {
    const cols = 13, base = pos.length / 3;
    for (let i = -half; i <= half; i++) {
      const w = track.wrap(mid + i), c = track.center[w], L = track.left[w], wall = side > 0 ? track.wallLeft[w] : track.wallRight[w];
      for (let q = 0; q < cols; q++) {
        const d = 0.9 + (q / (cols - 1)) * (BANK_DEPTH - 0.9), x = c.x + L.x * (wall + d) * side, z = c.z + L.z * (wall + d) * side, h = bankHeight(i / half, d);
        pos.push(x, (height(x, z) ?? c.y - 0.7) + h - (h < 0.02 ? 0.12 : 0), z);
      }
    }
    for (let i = 0; i < 2 * half; i++) for (let q = 0; q < cols - 1; q++) {
      const a = base + i * cols + q, b = a + 1, e = a + cols, f = e + 1;
      if (side > 0) idx.push(a, e, b, b, e, f); else idx.push(a, b, e, b, f, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.name = 'Banks'; m.receiveShadow = true; m.matrixAutoUpdate = false;
  return m;
}

/** height(x, z)：地形高度；bank：planBankCrowd 的結果；posts：崗亭的擺放資料（trackplan） */
export function placePeople(track, T, quality, height, bank = [], posts = []) {
  let s = 4242;
  const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const pick = ([a, b]) => a + Math.floor(R() * (b - a));
  const cells = new Map(); // 100 m 一格，方便視錐剔除
  const put = (x, y, z, yaw, kind, lit) => {
    const key = Math.floor(x / 100) + ',' + Math.floor(z / 100);
    if (!cells.has(key)) cells.set(key, { P: [], K: [], T: [], box: new THREE.Box3() });
    const c = cells.get(key), sc = kind === KIND.emptySeat ? 1 : 0.94 + R() * 0.12;
    c.P.push(x, y, z, yaw); c.K.push(kind, lit, sc, R() < 0.5 ? 1 : -1);
    const crew = kind >= KIND.crew[0] && kind < KIND.crew[1];
    c.T.push(...(crew ? [[.5, .5, .5], [.022, .035, .085], [.55, .16, .02]][Math.floor((x * 0.05 + z * 0.05) % 3 + 3) % 3] : SHIRTS[Math.floor(R() * SHIRTS.length)]));
    c.box.expandByPoint(new THREE.Vector3(x - 1, y, z - 1)); c.box.expandByPoint(new THREE.Vector3(x + 1, y + 2.2, z + 1));
  };
  const P = track.people;
  for (let i = 0; i < P.length; i += 6) if (quality > 0 || (i / 6) % 2 === 0) put(P[i], P[i + 2], -P[i + 1], P[i + 3], P[i + 4], P[i + 5]);
  const beside = (i, side, off, along) => { const c = track.center[i], L = track.left[i]; return [c.x + L.x * off * side + L.z * along, c.z + L.z * off * side - L.x * along, Math.atan2(L.z * side, -L.x * side)]; };
  for (const [i, side, d, j, up] of bank) {
    const wall = side > 0 ? track.wallLeft[i] : track.wallRight[i], [x, z, yaw] = beside(i, side, wall + d, j), y = height(x, z);
    if (y !== null) put(x, y + up, z, yaw + (R() - 0.5) * 0.9, R() < 0.06 ? KIND.photo : pick(KIND.standing), R() < 0.72 ? 1 : 0.15);
  }
  for (const p of posts) for (let k = 0; k < 2; k++) {
    const [x, z, yaw] = beside(track.wrap(Math.round(p.i)), p.side, p.offset - 1.4 + k * 0.5, k ? 1.9 : -1.8), y = height(x, z);
    if (y !== null) put(x, y + 0.02, z, yaw + (R() - 0.5), pick(KIND.marshal), 1);
  }
  const group = new THREE.Group(), mat = material(T), quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  group.name = 'People';
  for (const c of cells.values()) {
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(c.P), 4)); g.setAttribute('iK', new THREE.InstancedBufferAttribute(new Float32Array(c.K), 4)); g.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array(c.T), 3));
    g.instanceCount = c.P.length / 4; g.boundingBox = c.box; g.boundingSphere = c.box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; group.add(m);
  }
  return group;
}
