// 車尾水霧：每顆粒子只在產生時寫一次資料，之後的飄移、擴散、受光都由顯示卡計算
import * as THREE from 'three';
import { sprayAmount } from '../math.js';
import { noise } from './noise.js';
import { lampUniform, MAX_LAMPS, KEY_DIR } from './lamps.js';
import { warmPoint, WARM_COLOR } from './warm.js';
import { rainTime } from './rain.js';
import { HAZE, FOG_DENSITY } from './sun.js';

const TAILS = 6;
const CAP = [700, 3200, 6500];

/** 只把新增的粒子送到顯示卡 */
function flush(o) {
  if (o.next === o.sent) return;
  // 只送新增的那幾顆。three.js 上傳後會自己清掉範圍，所以這裡只加不清：某一格沒畫到，資料也不會漏
  for (const at of o.attr) {
    if (o.next > o.sent) at.addUpdateRange(o.sent * 4, (o.next - o.sent) * 4);
    else { at.addUpdateRange(o.sent * 4, (o.n - o.sent) * 4); if (o.next) at.addUpdateRange(0, o.next * 4); }
    at.needsUpdate = true;
  }
  o.sent = o.next;
}

export class Spray {
  constructor(quality) {
    const n = this.n = CAP[quality]; this.quality = quality;
    this.a = new Float32Array(n * 4); this.b = new Float32Array(n * 4); this.c = new Float32Array(n * 4);
    this.a.fill(0); for (let i = 0; i < n; i++) this.a[i * 4 + 3] = -100;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.attr = ['a', 'b', 'c'].map((k) => { const t = new THREE.InstancedBufferAttribute(this[k], 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('i' + k.toUpperCase(), t); return t; });
    g.instanceCount = n;
    this.tails = Array.from({ length: TAILS }, () => new THREE.Vector4(0, 0, 0, 0));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: quality === 0, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      defines: quality > 0 ? { SOFT: '' } : {},
      uniforms: { uT: rainTime, uL: lampUniform, uWarm: warmPoint, uLow: { value: 1 }, uKey: { value: KEY_DIR }, uTail: { value: this.tails }, tNoise: { value: noise() }, uNear: { value: new THREE.Vector2(2, 9) }, uK: { value: 1 }, uFocus: { value: new THREE.Vector3() },
        tZ: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(0.1, 6000) }, uFogC: { value: HAZE }, uFogD: { value: FOG_DENSITY } },
      vertexShader: /* glsl */`
        attribute vec4 iA, iB, iC; // A 位置＋出生時間；B 速度＋壽命；C 起始大小、最後大小、濃度、亂數
        uniform float uT, uK; uniform vec4 uL[ ${MAX_LAMPS} ], uTail[ ${TAILS} ]; uniform vec3 uKey, uFocus; uniform vec2 uNear; uniform vec4 uWarm[ 2 ]; uniform float uLow;
        varying vec2 vQ; varying float vA, vZ, vS, vSeed, vAge; varying vec3 vC, vRed; varying vec3 vKey;
        void main() {
          float age = uT - iA.w, t = age / iB.w;
          if ( t < 0.0 || t >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
          float drag = 1.9; vec3 p = iA.xyz + iB.xyz * ( 1.0 - exp( - drag * age ) ) / drag + vec3( 0.9, 0.0, 0.4 ) * age * age * 0.5;
          p.y -= 0.35 * age * age; 
          float s = mix( iC.x, iC.y, 1.0 - pow( 1.0 - t, 2.2 ) );
          p.y = max( p.y, iA.y - 0.2 + s * 0.42 ); // 不要沉到路面下
          vec4 mv = viewMatrix * vec4( p, 1.0 ); float rot = iC.w * 6.2832 + age * ( iC.w - 0.5 ) * 1.2;
          vQ = position.xy; vec2 q = mat2( cos( rot ), sin( rot ), - sin( rot ), cos( rot ) ) * position.xy;
          if ( iC.x < 0.12 ) { // 輪胎推開的水花沿著飛行方向拉長
            vec2 d = ( viewMatrix * vec4( iB.xyz, 0.0 ) ).xy; float dl = length( d ); if ( dl > 0.5 ) { d /= dl; q += d * dot( q, d ) * min( 2.4, dl * 0.12 ); } }
          mv.xy += q * s; vZ = -mv.z; vS = s; vSeed = iC.w; vAge = t;
          vec3 wp = p + ( vec4( q * s * 0.5, 0.0, 0.0 ) * viewMatrix ).xyz, V = normalize( p - cameraPosition );
          float e = 0.0; // 泛光燈：背光時水霧最亮
          for ( int i = 0; i < ${MAX_LAMPS}; i ++ ) { vec3 l = uL[ i ].xyz - wp; float d2 = dot( l, l ), c = dot( l / sqrt( d2 ), V ); e += uL[ i ].w / ( d2 + 90.0 ) * ( 0.09 + 0.24 * pow( max( c, 0.0 ), 3.0 ) ); }
          vC = vec3( 0.90, 0.95, 1.0 ) * ( 0.05 + min( e * 1.45, 1.9 ) ) * ( iC.x < 0.12 ? 1.7 : 1.15 ) * mix( 0.72, 1.12, smoothstep( 0.0, 5.0, wp.y - iA.y ) );
          for ( int i = 0; i < 2; i ++ ) { vec3 l = uWarm[ i ].xyz - wp; float d2 = dot( l, l ), c = dot( l / sqrt( d2 ), V ); vC += vec3( ${WARM_COLOR.join(', ')} ) * uWarm[ i ].w / ( d2 + 90.0 ) * ( 0.16 + 0.3 * pow( max( c, 0.0 ), 3.0 ) ); }
          vRed = vec3( 0.0 );
          for ( int i = 0; i < ${TAILS}; i ++ ) { vec3 l = uTail[ i ].xyz - wp; vRed.r += uTail[ i ].w / ( 1.0 + dot( l, l ) * 0.9 ); }
          vKey = mat3( viewMatrix ) * uKey; vec2 k = vec2( dot( vKey.xy, vec2( cos( rot ), sin( rot ) ) ), dot( vKey.xy, vec2( - sin( rot ), cos( rot ) ) ) ); vKey.xy = k;
          vA = iC.z * uK * smoothstep( 0.0, 0.06, t ) * pow( 1.0 - t, 1.35 ) * smoothstep( uNear.x, uNear.y, vZ - s * 0.35 );
          vA *= mix( uLow, 1.0, smoothstep( 0.4, 4.5, wp.y - iA.y ) );
          // 擋在鏡頭和主角車之間的霧變薄，車子才看得清楚
          vec4 fv = viewMatrix * vec4( uFocus, 1.0 ); vA *= mix( 0.08, 1.0, smoothstep( -3.0, 2.5, vZ + fv.z ) );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tNoise, tZ; uniform vec2 uRes, uNF; uniform vec3 uFogC; uniform float uFogD;
        varying vec2 vQ; varying float vA, vZ, vS, vSeed, vAge; varying vec3 vC, vRed, vKey;
        void main() {
          float r = length( vQ ); if ( r > 1.0 || vA < 0.002 ) discard;
          vec2 o = vec2( vSeed * 7.3, vSeed * 3.1 );
          vec4 n1 = texture2D( tNoise, vQ * 0.085 + o + vAge * 0.05 ), n2 = texture2D( tNoise, vQ * 0.27 + o.yx - vAge * 0.07 );
          float n = n1.r * 0.6 + n2.g * 0.4;
          float a = smoothstep( 1.0, 0.25, r + ( 0.52 - n ) * 2.3 ) * ( 1.0 - r * r ) * vA;
          #ifdef SOFT
            float z = texture2D( tZ, gl_FragCoord.xy / uRes ).r; z = uNF.x * uNF.y / ( uNF.y - z * ( uNF.y - uNF.x ) );
            a *= clamp( ( z - vZ + vS * 0.15 ) / ( vS * 0.55 + 0.05 ), 0.0, 1.0 );
          #endif
          if ( a < 0.002 ) discard;
          vec3 nr = vec3( vQ + ( vec2( n1.g, n2.b ) - 0.5 ) * 1.1, sqrt( max( 0.0, 1.0 - r * r ) ) );
          float lit = 0.62 + 0.46 * dot( nr, vKey ) + 0.9 * ( n2.r * 0.5 + n1.b * 0.5 - 0.5 );
          vec3 c = vC * max( lit, 0.16 ); float red = vRed.r * ( 0.6 + 0.8 * n );
          c = mix( c, vec3( 0.85, 0.03, 0.02 ) * ( 0.4 + red ), clamp( red * 0.75, 0.0, 0.8 ) ); // 紅燈把霧染紅，不是加白
          c = mix( c, uFogC, 1.0 - exp( - uFogD * uFogD * vZ * vZ ) );
          gl_FragColor = vec4( c, 1.0 );
          #ifndef SOFT
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          #endif
          gl_FragColor = vec4( gl_FragColor.rgb * a, a );
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.name = 'Spray';
    this.scene = new THREE.Scene(); // 中高畫質：另外畫到半解析度的圖層（film.js 合成）
    if (quality > 0) this.scene.add(this.mesh);
    this.strands = new Strands(quality);
    this.next = this.sent = 0; this.acc = new Map();
    this.R = new THREE.Vector3(); this.F = new THREE.Vector3(); this.P = new THREE.Vector3();
  }

  put(x, y, z, vx, vy, vz, life, s0, s1, alpha, born) {
    const i = this.next, k = i * 4; this.next = (i + 1) % this.n;
    this.a.set([x, y, z, born], k); this.b.set([vx, vy, vz, life], k); this.c.set([s0, s1, alpha, Math.random()], k);
  }

  /** views：CarView；player：玩家的車；driving：玩家正在開（自己的水霧要讓得出視線） */
  update(dt, views, camera, player, driving) {
    const u = this.mat.uniforms, t = rainTime.value, rnd = Math.random, cp = camera.position;
    u.uNear.value.set(...(driving ? [4, 18] : [1.2, 5])); u.uK.value = driving ? 0.6 : 0.8;
    this.driving = driving; u.uLow.value = driving ? (this.quality ? 0.6 : 0.28) : 1; // 低畫質沒有合成那一步的遮蔽上限，直接把低處的霧調淡
    u.uNF.value.set(camera.near, camera.far);
    u.uFocus.value.copy(player.rootPos);
    const near = [];
    for (const v of views) {
      const car = v.car, p = v.root.position, d = p.distanceTo(cp);
      if (d < 260) near.push([d, v]);
      const amt = sprayAmount(car.speed);
      if (d > 520 || amt < 0.02 || dt <= 0) continue;
      const wheels = car.wheels.filter((w) => w.grounded).length / 4; if (!wheels) continue;
      const F = this.F.set(0, 0, -1).applyQuaternion(v.root.quaternion), R = this.R.set(1, 0, 0).applyQuaternion(v.root.quaternion);
      const V = car.body.v, lod = d > 220 ? 0.4 : d > 110 ? 0.65 : 1, big = 1 / Math.sqrt(lod), rate = amt * wheels * lod * [0.35, 0.75, 1][this.quality];
      // 緊跟在別台車後面時，前車已經把水排掉一些：車陣裡的霧才不會疊成一面白牆
      let ahead = 0; for (const o of views) { if (o === v) continue; const e = this.P.copy(o.root.position).sub(p); if (e.lengthSq() < 4900 && e.dot(F) > 3) ahead++; }
      const dry = 1 / (1 + 0.35 * Math.min(ahead, 4));
      const acc = this.acc.get(car.uid) || [0, 0, 0]; this.acc.set(car.uid, acc);
      const spawn = (k, perSec, fn) => { acc[k] += perSec * rate * dt; while (acc[k] >= 1) { acc[k] -= 1; const back = rnd() * dt; fn(back); } };
      // 每顆都放回這一格之內的正確位置，幀率低也不會一團一團
      const at = (back, x, y, z) => this.P.copy(p).addScaledVector(F, z).addScaledVector(R, x).add({ x: -V.x * back, y: y - V.y * back, z: -V.z * back });
      spawn(0, 95, (b) => { // 擴散器捲起的大片水霧
        const x = (rnd() - 0.5) * 1.5, q = at(b, x, 0.35, -2.4 - rnd() * 0.6), k = 0.30 + rnd() * 0.22, s = (x * 1.9 + (rnd() - 0.5) * 3.4), up = (3.2 + rnd() * 5.6) * amt;
        this.put(q.x, q.y, q.z, V.x * k + R.x * s, up, V.z * k + R.z * s, 1.6 + rnd() * 1.5, 0.6, (3.6 + rnd() * 3.2) * big * (0.55 + 0.45 * amt), 0.34 * dry, t - b);
      });
      spawn(1, 70, (b) => { // 後輪甩起的水柱
        const sd = rnd() < 0.5 ? -1 : 1, q = at(b, sd * (0.68 + rnd() * 0.3), 0.25, -2.0), k = 0.42 + rnd() * 0.2, s = sd * (0.6 + rnd() * 2.2);
        this.put(q.x, q.y, q.z, V.x * k + R.x * s, (3.5 + rnd() * 5) * amt, V.z * k + R.z * s, 0.55 + rnd() * 0.5, 0.2, 2.0 * big, 0.5 * dry, t - b);
      });
      spawn(2, 90, (b) => { // 前輪往兩側推開的水花
        const sd = rnd() < 0.5 ? -1 : 1, q = at(b, sd * (0.92 + rnd() * 0.15), 0.12, 1.45), k = 0.66 + rnd() * 0.2, s = sd * (2.5 + rnd() * 5.5);
        this.put(q.x, q.y, q.z, V.x * k + R.x * s, (0.5 + rnd() * 1.7) * amt, V.z * k + R.z * s, 0.28 + rnd() * 0.3, 0.08, 0.95 * big, 0.7, t - b);
      });
    }
    this.strands.update(dt, views, camera, t);
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < TAILS; i++) {
      const v = near[i] && near[i][1];
      if (!v) { this.tails[i].w = 0; continue; }
      this.P.set(0, 0.42, 2.75).applyQuaternion(v.root.quaternion).add(v.root.position);
      this.tails[i].set(this.P.x, this.P.y, this.P.z, v.rainOn ? 2.6 : 0.35);
    }
    flush(this);
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.strands.dispose(); }
}

/** 水花細絲：輪胎甩出的水珠，一束一束沿同一方向飛散，受重力落下；快門時間內拉成細線。畫在主場景（全解析度才夠細） */
class Strands {
  constructor(quality) {
    const n = this.n = [1000, 8000, 16000][quality]; this.rate = [30, 220, 420][quality];
    this.a = new Float32Array(n * 4); this.b = new Float32Array(n * 4); for (let i = 0; i < n; i++) this.a[i * 4 + 3] = -100;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.attr = ['a', 'b'].map((k) => { const t = new THREE.InstancedBufferAttribute(this[k], 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('i' + k.toUpperCase(), t); return t; });
    g.instanceCount = n;
    this.vel = new THREE.Vector3(); this.last = new THREE.Vector3(); this.seen = false; this.next = this.sent = 0; this.acc = new Map();
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // 只加亮顏色，不動 alpha（那裡存的是路面濕度）
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uT: rainTime, uL: lampUniform, uWarm: warmPoint, uV: { value: this.vel }, uPx: { value: 0.001 } },
      vertexShader: /* glsl */`
        attribute vec4 iA, iB; uniform float uT, uPx; uniform vec4 uL[ ${MAX_LAMPS} ], uWarm[ 2 ]; uniform vec3 uV; varying vec3 vC; varying vec2 vQ;
        void main() {
          float age = uT - iA.w, t = age / iB.w; vQ = position.xy; vC = vec3( 0.0 );
          if ( t < 0.0 || t >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
          float k = 1.5, e = exp( - k * age ), h = fract( iA.w * 917.3 + iB.x * 3.7 ); vec3 v = iB.xyz * e; v.y -= 8.0 * age;
          vec3 p = iA.xyz + iB.xyz * ( 1.0 - e ) / k; p.y -= 4.0 * age * age;
          if ( p.y < iA.y - 0.3 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
          vec3 rel = v - uV, s = rel * min( 0.008, 0.6 / max( length( rel ), 0.1 ) );
          vec4 a = viewMatrix * vec4( p, 1.0 ), b = viewMatrix * vec4( p + s, 1.0 );
          if ( a.z > -0.6 || b.z > -0.6 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
          vec2 d = b.xy / b.z - a.xy / a.z, nrm = normalize( vec2( - d.y, d.x ) + 1e-6 );
          vec4 q = mix( a, b, position.y ); float real = 0.0022 + 0.0055 * h * h, w = max( real, uPx * - q.z * 0.8 ); q.xy += nrm * position.x * w;
          vec3 V = normalize( p - cameraPosition ); float l0 = 0.03;
          for ( int i = 0; i < ${MAX_LAMPS}; i ++ ) { vec3 l = uL[ i ].xyz - p; float d2 = dot( l, l ); l0 += uL[ i ].w / ( d2 + 60.0 ) * ( 0.10 + 0.9 * pow( max( dot( l / sqrt( d2 ), V ), 0.0 ), 4.0 ) ); }
          vC = vec3( 0.88, 0.94, 1.0 ) * l0;
          for ( int i = 0; i < 2; i ++ ) { vec3 l = uWarm[ i ].xyz - p; float d2 = dot( l, l ); vC += vec3( ${WARM_COLOR.join(', ')} ) * uWarm[ i ].w / ( d2 + 60.0 ) * ( 0.12 + 0.9 * pow( max( dot( l / sqrt( d2 ), V ), 0.0 ), 4.0 ) ); }
          vC = min( vC * 1.8, vec3( 1.1 ) ) * smoothstep( 0.0, 0.05, t ) * ( 1.0 - t * t ) * min( 1.0, real / w * 1.6 ) * 0.55 * smoothstep( 0.6, 2.5, - a.z );
          gl_Position = projectionMatrix * q;
        }`,
      fragmentShader: `varying vec3 vC; varying vec2 vQ; void main(){ gl_FragColor = vec4( vC * ( 1.0 - vQ.x * vQ.x ) * sin( 3.1416 * vQ.y ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'Strands';
  }

  update(dt, views, camera, t) {
    const cp = camera.position, rnd = Math.random;
    if (dt > 0) { const v = cp.clone().sub(this.last).divideScalar(dt); if (this.seen && v.length() < 120) this.vel.lerp(v, 1 - Math.exp(-dt * 14)); else this.vel.set(0, 0, 0); this.last.copy(cp); this.seen = true; }
    this.mat.uniforms.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, this.height || 720);
    const F = new THREE.Vector3(), R = new THREE.Vector3(), P = new THREE.Vector3(), near = camera.fov < 26 ? 260 : 90; // 長鏡頭拉得近，遠一點也要有
    for (const v of views) {
      const car = v.car, amt = sprayAmount(car.speed), p = v.root.position;
      if (dt <= 0 || amt < 0.02 || p.distanceTo(cp) > near || !car.wheels.some((w) => w.grounded)) continue;
      F.set(0, 0, -1).applyQuaternion(v.root.quaternion); R.set(1, 0, 0).applyQuaternion(v.root.quaternion);
      const V = car.body.v; let acc = (this.acc.get(car.uid) || 0) + this.rate * amt * dt;
      while (acc >= 1) {
        acc -= 1;
        const front = rnd() < 0.42, sd = rnd() < 0.5 ? -1 : 1, back = rnd() * dt, k = front ? 0.6 + rnd() * 0.32 : 0.3 + rnd() * 0.3;
        P.copy(p).addScaledVector(F, front ? 1.4 : -1.9).addScaledVector(R, sd * (front ? 1.02 : 0.75 + rnd() * 0.27));
        const side = sd * (front ? 5 + rnd() * 8 : 1.5 + rnd() * 5), up = (front ? 0.8 + rnd() * rnd() * 5 : 1.5 + rnd() * rnd() * 8) * (0.4 + 0.6 * amt), life = 0.18 + rnd() * 0.4;
        for (let j = 0; j < 8; j++) { // 一束八滴：同方向、不同快慢，拉成一條水絲
          const f = 0.35 + j * 0.1 + rnd() * 0.08, i = this.next; this.next = (i + 1) % this.n;
          this.a.set([P.x - V.x * back, P.y + 0.12 + rnd() * 0.05, P.z - V.z * back, t - back], i * 4);
          this.b.set([V.x * k + R.x * side * f + (rnd() - 0.5) * 0.5, up * f + (rnd() - 0.5) * 0.4, V.z * k + R.z * side * f + (rnd() - 0.5) * 0.5, life * (0.7 + rnd() * 0.5)], i * 4);
        }
      }
      this.acc.set(car.uid, acc);
    }
    flush(this);
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
