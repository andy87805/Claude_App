// 賽車的畫面：從 car.glb 複製一份、換上車隊塗裝、建立車輪/DRS/方向盤的樞軸，並跟著物理狀態更新。
import * as THREE from 'three';
import { V3 } from './math.js';
import { TEAMS } from './race.js';

const WHEELS = ['FL', 'FR', 'RL', 'RR'];

/** 從 GLB 範本讀出車輪輪轂位置（Unity 慣例：x 右、y 上、z 前）與車身尺寸 */
export function readCarLayout(template) {
  template.updateMatrixWorld(true);
  const hubs = WHEELS.map((w) => {
    const o = template.getObjectByName('Wheel_' + w);
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    return new V3(p.x, p.y, -p.z);
  });
  const box = new THREE.Box3().setFromObject(template.getObjectByName('Body'));
  const size = box.getSize(new THREE.Vector3());
  return { hubs, hull: { length: size.z, width: Math.max(size.x, 1.9) } };
}

export class CarView {
  constructor(template, mats, car, quality) {
    this.car = car;
    const root = template.clone(true);
    this.root = root;
    // 車隊塗裝
    const team = TEAMS[car.team];
    const primary = mats.Paint_Primary.clone();
    primary.color.setRGB(...team.primary, THREE.SRGBColorSpace);
    const accent = mats.Paint_Accent.clone();
    accent.color.setRGB(...team.accent, THREE.SRGBColorSpace);
    const rain = mats.RainLight.clone();
    this.rainLight = rain;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => ({ Paint_Primary: primary, Paint_Accent: accent, RainLight: rain }[m.name] || m);
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      o.castShadow = quality > 0;
      o.receiveShadow = quality > 0;
    });
    // 車輪：轉向樞軸（在輪轂）→ 轉動的車輪
    this.wheels = WHEELS.map((w) => {
      const wheel = root.getObjectByName('Wheel_' + w);
      const caliper = root.getObjectByName('Caliper_' + w);
      const steer = new THREE.Group();
      steer.position.copy(wheel.position);
      root.add(steer);
      steer.add(wheel);
      wheel.position.set(0, 0, 0);
      if (caliper) { steer.add(caliper); caliper.position.set(0, 0, 0); }
      return { steer, spin: wheel, base: steer.position.clone() };
    });
    this.drs = root.getObjectByName('DRS_Flap');
    this.steering = root.getObjectByName('SteeringWheel');
    this.steeringBase = this.steering ? this.steering.quaternion.clone() : null;
    this.tmpQ = new THREE.Quaternion();
    this.axisZ = new THREE.Vector3(0, 0, 1);
  }

  /** alpha：物理步之間的內插比例 */
  update(alpha) {
    const c = this.car, b = c.body;
    // 內插質心位置與姿態，再換算成車身原點
    const q = c.prevQ.slerp(b.q, alpha);
    const pos = c.prevPos.lerp(b.pos, alpha);
    const comW = q.rotate(new V3(c.com.x, c.com.y, -c.com.z));
    this.root.position.set(pos.x - comW.x, pos.y - comW.y, pos.z - comW.z);
    this.root.quaternion.set(q.x, q.y, q.z, q.w);

    for (let i = 0; i < 4; i++) {
      const w = c.wheels[i], v = this.wheels[i];
      v.steer.position.set(v.base.x, v.base.y + c.wheelOffset(w), v.base.z);
      v.steer.rotation.set(0, (-w.steerAngle * Math.PI) / 180, 0);
      v.spin.rotation.set(-w.spinAngle, 0, 0);
    }
    if (this.drs) this.drs.rotation.x = (-22 * Math.PI / 180) * c.drsLerp;
    if (this.steering) {
      this.tmpQ.setFromAxisAngle(this.axisZ, -c.steerInput * Math.PI / 2);
      this.steering.quaternion.copy(this.steeringBase).multiply(this.tmpQ);
    }
    // 尾燈：ERS 回收時閃爍（真實賽車的規則）
    if (this.rainLight) {
      const blink = c.powertrain.ersHarvesting && Math.floor(c.time * 4) % 2 === 0;
      this.rainLight.emissiveIntensity = blink ? 8 : 1.5;
    }
  }
}
