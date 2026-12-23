// 雨夜的賽道燈：沿賽道的高燈柱（燈頭、光暈）、照亮四周的點光源、夜間環境光
import * as THREE from 'three';

export const KEY_DIR = new THREE.Vector3(0.42, 0.82, 0.38).normalize(); // 有影子的主燈方向（看台頂的整排泛光燈）
export const MAX_LAMPS = 8;
const COUNT = [2, 5, 8], POWER = 1700, HEIGHT = 23, SPACING = 62;

/** 離鏡頭最近的幾盞燈（xyz 位置、w 強度）：點光源、水霧、雨絲都用同一份 */
export const lampUniform = { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, 30, 0, 0)) };

/** 車身反射用的環境：一圈遠近不同的燈 */
export function nightEnvironment(scene) {
  const g = new THREE.SphereGeometry(1, 12, 8);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (i % 3) * 0.13, el = [0.16, 0.42, 0.24, 0.78][i % 4], r = 800;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.96, 1).multiplyScalar([13, 20, 9, 24][i % 4]) }));
    m.position.set(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r);
    m.scale.set(46, 17, 46); m.lookAt(0, 0, 0);
    scene.add(m);
  }
}

/** 燈柱位置：每 62 公尺一根、左右交錯，站在護牆外；碰到建築就改裝在屋頂 */
export function planLamps(track, boxes = []) {
  const every = Math.max(1, Math.round(SPACING / track.step)), out = [];
  for (let i = 0, k = 0; i + every / 2 < track.count; i += every, k++) {
    const side = k % 2 ? 1 : -1, c = track.center[i], L = track.left[i];
    const wall = side > 0 ? track.wallLeft[i] : track.wallRight[i];
    const d = side * (Math.min(wall, 45) + 4), x = c.x + L.x * d, z = c.z + L.z * d;
    const b = boxes.find((q) => x > q.min.x - 1.5 && x < q.max.x + 1.5 && z > q.min.z - 1.5 && z < q.max.z + 1.5);
    const base = b ? b.max.y - 0.5 : c.y - 3, top = Math.max(c.y + HEIGHT, b ? b.max.y + 4 : -Infinity);
    out.push({ x, z, base, top, dx: -side * L.x, dz: -side * L.z });
  }
  return out;
}

/** 光暈：雨水裡散開的光，遠處的燈縮成一點 */
export function makeHalo(points, color, size) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(points.flatMap((p) => [p.x, p.y, p.z])), 3)); g.instanceCount = points.length;
  const halo = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(...color) }, uS: { value: size } },
    vertexShader: `attribute vec3 iP; uniform float uS; varying vec2 vQ; varying float vD; void main(){ vQ = position.xy; vec4 mv = viewMatrix * vec4( iP, 1.0 ); vD = -mv.z;
      mv.xy += position.xy * uS * ( 5.0 + min( vD, 700.0 ) * 0.014 ); mv.z += 2.0; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vQ; varying float vD; uniform vec3 uC; void main(){ float r = length( vQ ); if ( r > 1.0 ) discard; float f = 1.0 - r;
      float v = ( 0.10 * f * f + 0.9 * pow( f, 7.0 ) + 9.0 * smoothstep( 0.10, 0.02, r ) ) * exp( - vD * 0.0016 ); gl_FragColor = vec4( uC * v, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  halo.frustumCulled = false; halo.renderOrder = 3;
  return halo;
}

export function buildLamps(scene, track, root) {
  const boxes = [];
  for (const o of root.children) {
    if (/^(Road|Kerb|Apron|Gravel|Grass|Terrain|Mountains|StartLine|Grid|Fence|TyreWall|Wall|Barrier|Line)/.test(o.name)) continue;
    const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3());
    if (s.y > 4 && s.x < 260 && s.z < 260) boxes.push(b);
  }
  const lamps = planLamps(track, boxes), n = lamps.length, group = new THREE.Group();
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.34, 1, 8).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x2b2e31, metalness: 0.6, roughness: 0.5 }), n);
  const frame = new THREE.InstancedMesh(new THREE.BoxGeometry(4.6, 1.7, 0.25), pole.material, n);
  const bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.34, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.92, 0.97, 1).multiplyScalar(48), fog: false }), n * 8);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), look = new THREE.Object3D();
  lamps.forEach((l, i) => {
    pole.setMatrixAt(i, m.compose(p.set(l.x, l.base, l.z), q.identity(), new THREE.Vector3(1, l.top - l.base, 1)));
    look.position.set(l.x, l.top, l.z); look.lookAt(l.x + l.dx * 20, l.top - 13, l.z + l.dz * 20); look.updateMatrixWorld();
    frame.setMatrixAt(i, look.matrixWorld);
    for (let k = 0; k < 8; k++) {
      p.set(((k % 4) - 1.5) * 1.1, k < 4 ? 0.42 : -0.42, 0.14).applyMatrix4(look.matrixWorld);
      bulbs.setMatrixAt(i * 8 + k, m.compose(p, look.quaternion, one));
    }
  });
  for (const o of [pole, frame, bulbs]) o.frustumCulled = false;
  const halo = makeHalo(lamps.map((l) => new THREE.Vector3(l.x + l.dx * 0.6, l.top, l.z + l.dz * 0.6)), [0.86, 0.94, 1], 1);
  group.add(pole, frame, bulbs, halo); group.name = 'Lamps';
  scene.add(group);

  const lights = Array.from({ length: MAX_LAMPS }, () => { const l = new THREE.PointLight(new THREE.Color(0.88, 0.95, 1), 0, 0, 2); scene.add(l); return l; });
  const order = lamps.map((_, i) => i), dist = new Float32Array(n), f = new THREE.Vector3();
  let used = 0;
  return {
    lamps, group,
    setQuality(quality) { used = COUNT[quality]; lights.forEach((l, i) => { l.visible = i < used; }); },
    /** 每格挑最近的幾盞；第 n+1 盞的距離當作淡出邊界，換燈時不會閃一下 */
    update(camera, focus) {
      camera.getWorldDirection(f);
      const k0 = camera.fov < 26 ? 1 : 0.5; // 長鏡頭：燈要跟著遠處的主角車，不是跟著鏡頭
      const x = THREE.MathUtils.lerp(camera.position.x, focus.x, k0) + f.x * 18, z = THREE.MathUtils.lerp(camera.position.z, focus.z, k0) + f.z * 18;
      for (let i = 0; i < n; i++) dist[i] = Math.hypot(lamps[i].x - x, lamps[i].z - z);
      order.sort((a, b) => dist[a] - dist[b]);
      const edge = dist[order[Math.min(used, n - 1)]];
      for (let i = 0; i < MAX_LAMPS; i++) {
        const u = lampUniform.value[i];
        if (i >= used) { u.w = 0; continue; }
        const l = lamps[order[i]], k = THREE.MathUtils.smoothstep(edge - dist[order[i]], 0, edge * 0.3);
        u.set(l.x + l.dx, l.top, l.z + l.dz, POWER * k);
        lights[i].position.set(u.x, u.y, u.z); lights[i].intensity = u.w;
      }
    },
  };
}
