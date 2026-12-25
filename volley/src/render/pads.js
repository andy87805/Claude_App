// 自由練習場邊的發光圓圈：走進去就切換選項或開始比賽
import * as THREE from 'three';
import { float, length, smoothstep, uniform, uv, vec4, mix, vec3, abs } from 'three/tsl';
import { canvasTexture, FONT } from './stages/kit.js';

const R = 0.72, HOLD = 0.55;

/** @param items [{id, color, label() , action()}]，side 為人所在的那一側（-1/1） */
export function createPads(scene, items, side) {
  const root = new THREE.Group();
  scene.add(root);
  const d = length(uv().sub(0.5)).mul(2);
  const geo = new THREE.PlaneGeometry(R * 2, R * 2).rotateX(-Math.PI / 2);
  const pads = items.map((it, i) => {
    const level = uniform(0), tint = uniform(new THREE.Color(it.color));
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    const edge = float(1).sub(smoothstep(0.045, 0.06, abs(d.sub(0.88)))), thin = float(1).sub(smoothstep(0.02, 0.03, abs(d.sub(0.66))));
    const disc = float(1).sub(smoothstep(0.9, 0.92, d));
    mat.colorNode = vec4(mix(tint, vec3(1), edge.mul(0.45)), edge.mul(0.95).max(thin.mul(0.7)).max(disc.mul(level.mul(0.6).add(0.22))));
    const disk = new THREE.Mesh(geo, mat);
    const z = side * (6.1 + (i % 2) * 0.5), x = side * (1.3 + i * 1.85);
    disk.position.set(x, 0.014, z); disk.renderOrder = 1;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.42), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    sign.position.set(x, 0.72, z); sign.renderOrder = 6;
    root.add(disk, sign);
    let text = null, inside = 0, armed = true;
    const draw = () => {
      const s = it.label();
      if (s === text) return;
      text = s;
      sign.material.map?.dispose();
      sign.material.map = canvasTexture(480, 84, (g, w, h) => {
        g.font = `900 46px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.strokeStyle = '#17171a'; g.lineWidth = 13; g.strokeText(s, w / 2, h / 2);
        g.fillStyle = it.color; g.fillText(s, w / 2, h / 2);
      });
      sign.material.needsUpdate = true;
    };
    draw();
    return {
      update(dt, pos, camera) {
        const on = Math.hypot(pos.x - x, pos.z - z) < R && pos.y < 0.05;
        inside = on && armed ? inside + dt : 0;
        if (!on) armed = true;
        level.value = Math.min(1, inside / HOLD);
        if (inside >= HOLD) { armed = false; inside = 0; it.action(); draw(); }
        sign.quaternion.copy(camera.quaternion);
      },
      dispose() { sign.material.map?.dispose(); sign.material.dispose(); sign.geometry.dispose(); mat.dispose(); },
    };
  });
  return {
    update(dt, pos, camera) { for (const p of pads) p.update(dt, pos, camera); },
    dispose() { for (const p of pads) p.dispose(); geo.dispose(); root.removeFromParent(); },
  };
}
