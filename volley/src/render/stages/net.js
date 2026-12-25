// 球網、球柱與標誌桿。各場景只有顏色不同
import * as THREE from 'three';
import { abs, float, positionLocal, smoothstep, texture, uniform, vec3, vec4 } from 'three/tsl';
import { canvasTexture, Solid } from './kit.js';
import { outlineMaterial } from '../toon.js';
import { COURT_HALF_WID, NET_HEIGHT, NET_BOTTOM } from '../../sim/constants.js';

const POST_Z = COURT_HALF_WID + 0.42;

/** @param c {post, postTop, tape, cord} */
export function buildNet({ post, postTop = '#dfe9f2', tape = '#ffffff', cord = '#0e0f12' }) {
  const g = new THREE.Group();
  const width = POST_Z * 2, deep = NET_HEIGHT - NET_BOTTOM, mid = (NET_HEIGHT + NET_BOTTOM) / 2;
  const mesh = canvasTexture(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.strokeStyle = cord; c.lineWidth = 11; c.strokeRect(0, 0, 64, 64); }, true);
  mesh.repeat.set(Math.round(width / 0.13), Math.round(deep / 0.13));
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const sway = uniform(0), swayZ = uniform(0); // 球打到網時的晃動
  const near = float(1).sub(smoothstep(0, 1.6, abs(positionLocal.x.add(swayZ))));
  mat.positionNode = positionLocal.add(vec3(0, 0, near.mul(sway).mul(smoothstep(-0.6, 0.45, positionLocal.y.negate().div(deep)).add(0.35))));
  const t = texture(mesh);
  mat.colorNode = vec4(t.rgb, t.a);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(width, deep, 40, 6), mat);
  net.rotation.y = Math.PI / 2;
  net.position.set(0, mid, 0);
  g.add(net);

  const s = new Solid(undefined, 0.82), caster = [];
  const bar = (geo, color, at) => { caster.push(geo.clone().translate(...at)); s.add(geo, color, { at }); };
  bar(new THREE.BoxGeometry(0.03, 0.075, width), tape, [0, NET_HEIGHT - 0.037, 0]);
  bar(new THREE.BoxGeometry(0.026, 0.04, width), tape, [0, NET_BOTTOM, 0]);
  for (const z of [-1, 1]) {
    bar(new THREE.BoxGeometry(0.028, deep, 0.05), tape, [0, mid, z * COURT_HALF_WID]);
    bar(new THREE.CylinderGeometry(0.062, 0.062, NET_BOTTOM + 0.1, 10), post, [0, (NET_BOTTOM + 0.1) / 2, z * POST_Z]);
    bar(new THREE.CylinderGeometry(0.045, 0.045, NET_HEIGHT - NET_BOTTOM + 0.08, 10), postTop, [0, (NET_HEIGHT + NET_BOTTOM + 0.1) / 2 + 0.04, z * POST_Z]);
    for (let i = 0; i < 9; i++) s.add(new THREE.CylinderGeometry(0.013, 0.013, 0.15, 6), i % 2 ? '#ffffff' : '#d8342c', { at: [0, NET_BOTTOM + 0.075 + i * 0.15, z * (COURT_HALF_WID + 0.03)] });
  }
  const solid = s.mesh();
  solid.castShadow = true;
  g.add(solid);
  for (const geo of caster) { geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, outlineMaterial(0.007))); }

  let vel = 0;
  return {
    group: g,
    hit(z, strength) { swayZ.value = z; vel = strength * 1.2; },
    update(dt) {
      // 阻尼彈簧
      const steps = Math.max(1, Math.ceil(dt / 0.01));
      for (let i = 0; i < steps; i++) { vel += (-sway.value * 260 - vel * 5) * (dt / steps); sway.value += vel * (dt / steps); }
    },
  };
}
