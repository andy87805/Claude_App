// 特效：胎痕（環狀緩衝區的條帶網格）、輪胎煙（點精靈粒子）、碎石/草地揚塵。
import * as THREE from 'three';

const MAX_SEG = 6000;

export class Skidmarks {
  constructor(scene) {
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_SEG * 4 * 3);
    this.alpha = new Float32Array(MAX_SEG * 4);
    const idx = new Uint32Array(MAX_SEG * 6);
    for (let i = 0; i < MAX_SEG; i++) {
      const v = i * 4;
      idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: `attribute float alpha; varying float vA;
        #include <common>
        #include <fog_pars_vertex>
        void main(){ vA = alpha; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `varying float vA;
        #include <common>
        #include <fog_pars_fragment>
        void main(){ gl_FragColor = vec4(0.02,0.02,0.02, vA * 0.8);
        #include <fog_fragment>
        }`,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.next = 0;
    this.last = new Map(); // 每個輪子上一個點
    this.dirtyMin = Infinity; this.dirtyMax = -1;
  }

  /** key：輪子識別；p：接地點；right：輪胎右方；intensity 0..1 */
  add(key, p, right, intensity, width = 0.32) {
    const prev = this.last.get(key);
    if (intensity <= 0.02) { this.last.delete(key); return; }
    const hw = width / 2;
    const l = { x: p.x - right.x * hw, y: p.y + 0.01, z: p.z - right.z * hw };
    const r = { x: p.x + right.x * hw, y: p.y + 0.01, z: p.z + right.z * hw };
    if (prev) {
      const dx = p.x - prev.p.x, dz = p.z - prev.p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 0.25) return; // 每 0.5 m 一段
      if (d2 < 9) {
        const i = this.next;
        this.next = (this.next + 1) % MAX_SEG;
        const o = i * 12;
        const P = this.pos;
        P[o] = prev.l.x; P[o + 1] = prev.l.y; P[o + 2] = prev.l.z; P[o + 3] = l.x; P[o + 4] = l.y; P[o + 5] = l.z;
        P[o + 6] = r.x; P[o + 7] = r.y; P[o + 8] = r.z; P[o + 9] = prev.r.x; P[o + 10] = prev.r.y; P[o + 11] = prev.r.z;
        const A = this.alpha, k = i * 4;
        A[k] = prev.a; A[k + 1] = intensity; A[k + 2] = intensity; A[k + 3] = prev.a;
        this.dirtyMin = Math.min(this.dirtyMin, i);
        this.dirtyMax = Math.max(this.dirtyMax, i);
      }
    }
    this.last.set(key, { p: { x: p.x, z: p.z }, l, r, a: intensity });
  }

  /** 只把這一格新增的那幾段送到顯示卡（整個緩衝區有 380 KB，每格全部重送會卡） */
  flush() {
    if (this.dirtyMax < 0) return;
    const { position, alpha } = this.mesh.geometry.attributes;
    const a = this.dirtyMin, n = this.dirtyMax - this.dirtyMin + 1;
    position.clearUpdateRanges(); alpha.clearUpdateRanges();
    if (n > MAX_SEG / 2) {
      // 環狀緩衝區剛好繞回開頭（很少發生）：整個重送
    } else {
      position.addUpdateRange(a * 12, n * 12);
      alpha.addUpdateRange(a * 4, n * 4);
    }
    position.needsUpdate = alpha.needsUpdate = true;
    this.dirtyMin = Infinity; this.dirtyMax = -1;
  }
}

const MAX_P = 700;

export class Smoke {
  constructor(scene, texture) {
    this.p = new Float32Array(MAX_P * 3);
    this.v = new Float32Array(MAX_P * 3);
    this.life = new Float32Array(MAX_P);
    this.maxLife = new Float32Array(MAX_P).fill(1);
    this.size = new Float32Array(MAX_P);
    this.col = new Float32Array(MAX_P * 3);
    this.alphaA = new Float32Array(MAX_P);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alphaA, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { map: { value: texture }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC;
        uniform float scale;
        void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying float vA; varying vec3 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.01) discard; }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
    this.next = 0;
    this.alive = 0;
  }

  setViewportHeight(h, fovDeg) { this.points.material.uniforms.scale.value = h / (2 * Math.tan((fovDeg * Math.PI) / 360)); }

  emit(p, v, size, life, color) {
    const i = this.next;
    this.next = (this.next + 1) % MAX_P;
    const k = i * 3;
    this.p[k] = p.x; this.p[k + 1] = p.y; this.p[k + 2] = p.z;
    this.v[k] = v.x; this.v[k + 1] = v.y; this.v[k + 2] = v.z;
    this.alive = MAX_P;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.col.set(color, i * 3);
  }

  update(dt) {
    if (!this.alive) return; // 沒有粒子時不用更新也不用上傳
    let alive = 0;
    for (let i = 0; i < MAX_P; i++) {
      if (this.life[i] <= 0) { this.alphaA[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.v[k] *= 1 - dt * 1.5; this.v[k + 2] *= 1 - dt * 1.5;
      this.v[k + 1] = this.v[k + 1] * (1 - dt) + 0.6 * dt;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      this.size[i] += dt * 2.2;
      this.alphaA[i] = Math.sin(Math.PI * Math.min(1, t * 1.2)) * 0.5;
      alive++;
    }
    this.alive = alive;
    const g = this.points.geometry.attributes;
    g.position.needsUpdate = g.size.needsUpdate = g.alpha.needsUpdate = g.color.needsUpdate = true;
  }
}

/** 每台車每個畫面呼叫一次：依輪胎滑移與路面產生胎痕、煙、揚塵 */
export function emitTireEffects(car, skid, smoke, dt, quality) {
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i];
    const key = car.uid * 4 + i;
    if (!w.grounded) { skid.add(key, null, null, 0); continue; }
    const slip = w.tire.combinedSlip;
    const kind = w.surface ? w.surface.kind : 'asphalt';
    const paved = kind === 'asphalt' || kind === 'kerb' || kind === 'apron';
    const speed = Math.abs(w.vx) + Math.abs(w.vy);
    const intensity = paved ? Math.min(1, Math.max(0, (slip - 1.15) * 1.2)) * Math.min(1, speed / 6) : 0;
    skid.add(key, w.contact, w.right, intensity);
    if (quality === 0) continue;
    if (paved && intensity > 0.35 && Math.random() < intensity * dt * 40) {
      smoke.emit(w.contact, { x: (Math.random() - 0.5) * 2, y: 0.5, z: (Math.random() - 0.5) * 2 }, 0.8, 1.6 + Math.random(), [0.85, 0.85, 0.85]);
    } else if (!paved && speed > 8 && Math.random() < dt * Math.min(30, speed)) {
      const c = kind === 'gravel' ? [0.62, 0.56, 0.47] : [0.42, 0.38, 0.28];
      smoke.emit(w.contact, { x: car.body.v.x * 0.2, y: 1.2, z: car.body.v.z * 0.2 }, 0.6, 0.9, c);
    }
  }
}
