// 攝影機：追車（近/遠）、T 型攝影機、座艙、電視轉播；速度 FOV、路緣石震動、選單環繞（Unity 版 CameraRig.cs 的移植）。
import * as THREE from 'three';
import { invLerp, clamp } from './math.js';

export const CAMERA_MODES = ['追車', '遠距追車', 'T 型攝影機', '座艙', '轉播'];

const v3 = (v) => new THREE.Vector3(v.x, v.y, v.z);

export class CameraRig {
  constructor(camera, mode = 0) {
    this.cam = camera;
    this.mode = mode;
    this.baseFov = 58;
    this.smoothPos = new THREE.Vector3();
    this.smoothQ = new THREE.Quaternion();
    this.orbit = 0;
    this.tvIndex = -1;
    this.shakeT = 0;
    this.lookBack = false;
    this.initialized = false;
    this.free = { x: 0, y: 0, w: 1, h: 1 }; // 主選單沒蓋住的畫面範圍
    this.held = { ...this.free };
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  next() { this.mode = (this.mode + 1) % CAMERA_MODES.length; }

  /** view：CarView（內插後的位置），car：物理車 */
  update(dt, view, car, phase, track, ground) {
    const cam = this.cam;
    const root = view.root;
    const pos = root.position;
    const q = root.quaternion;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const speed = car.speed;
    if (!this.initialized) {
      this.smoothPos.copy(pos).addScaledVector(fwd, -7).add(new THREE.Vector3(0, 2, 0));
      this.smoothQ.copy(q);
      this.initialized = true;
    }

    if (phase === 'menu') { this.menuShot(dt, pos, fwd); return; }

    const fovKick = invLerp(30, 95, speed);
    const shake = this.shake(speed, dt, car);

    if (this.mode === 0 || this.mode === 1) {
      const dist = this.mode === 0 ? 6.2 : 9.5;
      const height = this.mode === 0 ? 1.75 : 2.6;
      let dir = fwd.clone();
      const v = v3(car.body.v);
      if (v.lengthSq() > 25) dir.lerp(v.normalize(), 0.35);
      dir.y *= 0.4;
      if (this.lookBack) dir.negate();
      dir.normalize();
      const desired = pos.clone().addScaledVector(dir, -dist).add(new THREE.Vector3(0, height, 0));
      const k = 1 - Math.exp(-dt / 0.06);
      this.smoothPos.lerp(desired, k);
      // 不要鑽到地底
      const gy = ground.heightAt(this.smoothPos.x, this.smoothPos.y + 2, this.smoothPos.z);
      if (gy !== null) this.smoothPos.y = Math.max(this.smoothPos.y, gy + 0.5);
      const look = pos.clone().add(new THREE.Vector3(0, 0.9, 0)).addScaledVector(dir, 2.5);
      cam.position.copy(this.smoothPos).addScaledVector(shake, 0.5);
      cam.lookAt(look);
      this.setFov(this.baseFov + fovKick * 10);
    } else if (this.mode === 2 || this.mode === 3) {
      const off = this.mode === 2 ? new THREE.Vector3(0, 1.13, 0.05) : new THREE.Vector3(0, 0.79, -0.44);
      const p = off.applyQuaternion(q).add(pos);
      let r = q.clone();
      if (this.lookBack) r.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      if (this.mode === 3) {
        // 頭部跟著 G 力晃動
        const e = new THREE.Euler(car.longitudinalG * 0.8 * THREE.MathUtils.DEG2RAD, -car.lateralG * 0.6 * THREE.MathUtils.DEG2RAD,
          car.lateralG * 1.2 * THREE.MathUtils.DEG2RAD);
        r.multiply(new THREE.Quaternion().setFromEuler(e));
      }
      this.smoothQ.slerp(r, 1 - Math.exp(-dt * 25));
      cam.position.copy(p).add(shake);
      cam.quaternion.copy(this.smoothQ);
      this.setFov((this.mode === 3 ? 64 : 62) + fovKick * 6);
      this.smoothPos.copy(cam.position);
    } else {
      // 轉播：選最近的攝影機
      const cams = track.tvCameras;
      let best = 0, bd = Infinity;
      for (let i = 0; i < cams.length; i++) {
        const d = v3(cams[i]).distanceToSquared(pos);
        if (d < bd) { bd = d; best = i; }
      }
      if (this.tvIndex < 0 || bd < v3(cams[this.tvIndex]).distanceToSquared(pos) * 0.6) this.tvIndex = best;
      const p = v3(cams[this.tvIndex]);
      const aim = pos.clone().add(new THREE.Vector3(0, 0.4, 0)).addScaledVector(v3(car.body.v), 0.12);
      const dist = p.distanceTo(aim);
      cam.position.copy(p);
      const target = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, aim, new THREE.Vector3(0, 1, 0)));
      cam.quaternion.slerp(target, 1 - Math.exp(-dt * 12));
      this.setFov(clamp(2 * Math.atan(7 / dist) * THREE.MathUtils.RAD2DEG, 4, 60));
      this.smoothPos.copy(cam.position);
    }
  }

  /** 主選單：在車的右前方低角度慢慢左右移動，背景是看台；車放在沒被選單蓋住的範圍（free）中間 */
  menuShot(dt, pos, fwd) {
    const cam = this.cam, f = this.free, h = this.held;
    const k = this.initializedMenu ? 1 - Math.exp(-dt / 0.18) : 1; // 面板展開時鏡頭跟著平移
    this.initializedMenu = true;
    for (const n of ['x', 'y', 'w', 'h']) h[n] += (f[n] - h[n]) * k;
    if (!this.still) this.orbit += dt;
    // 需要多遠才裝得下整台車；太遠會被前面發車格的車擋住，所以超過 8 公尺就改成加大視角
    let tv = Math.tan(17 * THREE.MathUtils.DEG2RAD);
    const want = 3.3 / Math.min(h.w * tv * cam.aspect, h.h * tv * 1.7), dist = clamp(want, 6, 8);
    tv *= clamp(want / dist, 1, 1.9);
    this.setFov(2 * Math.atan(tv) * THREE.MathUtils.RAD2DEG);
    const th = tv * cam.aspect;
    const a = 0.42 + Math.sin(this.orbit * 0.16) * 0.2; // 與車頭方向的夾角
    const dir = fwd.clone().setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    cam.position.copy(pos).addScaledVector(dir, dist);
    cam.position.y += 0.35 + dist * 0.06;
    cam.lookAt(pos.x + fwd.x * 0.7, pos.y + 0.45, pos.z + fwd.z * 0.7);
    // 可用範圍的中心相對於畫面中心的位移（−1..1）→ 轉動鏡頭
    cam.rotateY(Math.atan((2 * h.x + h.w - 1) * th));
    cam.rotateX(-Math.atan((1 - 2 * h.y - h.h) * tv));
    this.smoothPos.copy(cam.position);
  }

  setFov(f) {
    if (Math.abs(this.cam.fov - f) > 0.01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); }
  }

  shake(speed, dt, car) {
    this.shakeT += dt;
    let amp = invLerp(40, 95, speed) * 0.006;
    for (const w of car.wheels) if (w.grounded && w.surface && w.surface.rumble > 0) amp += w.surface.rumble * 0.02 * invLerp(5, 40, speed);
    const t = this.shakeT;
    const x = Math.sin(t * 71.3) * 0.6 + Math.sin(t * 43.7 + 1.3) * 0.4;
    const y = Math.sin(t * 89.1 + 0.4) * 0.6 + Math.sin(t * 57.9) * 0.4;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion);
    return right.multiplyScalar(x * amp).addScaledVector(up, y * amp);
  }
}
