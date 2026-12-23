// 攝影機：追車（近/遠）、T 型攝影機、座艙、電視轉播；速度 FOV、路緣石震動、選單環繞（Unity 版 CameraRig.cs 的移植）。
import { clearView } from './track.js';
import * as THREE from 'three';
import { invLerp, clamp } from './math.js';

export const CAMERA_MODES = ['追車', '遠距追車', 'T 型攝影機', '座艙', '轉播', '導播'];
/** 導播模式的鏡頭順序：[種類, 秒數]。固定機位會在車子開過去之後提早切 */
export const SHOTS = [['front', 5], ['halo', 4.5], ['side', 5], ['tail', 4], ['heli', 5.5], ['front', 5], ['chase', 4], ['side', 5], ['wing', 4.5], ['heli', 5]];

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
    this.shot = -1; this.shotT = 0; this.cut = false; // 導播模式；cut：這一格剛換鏡頭
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** 導播模式現在是不是車上的鏡頭（鏡頭會沾到水珠） */
  get onboard() { return this.shot >= 0 && /halo|wing/.test(SHOTS[this.shot][0]); }

  next() { this.mode = (this.mode + 1) % CAMERA_MODES.length; }

  /** view：CarView（內插後的位置），car：物理車 */
  update(dt, view, car, phase, track, ground) {
    const cam = this.cam, wasTv = this.tvIndex; this.cut = false;
    if (this.finish) { this.finishShot(view, car, track, ground); return; }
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

    if (this.mode === 5) { this.direct(dt, pos, q, fwd, car, track, ground, shake); return; }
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
      this.cut = this.tvIndex !== wasTv;
      const p = v3(cams[this.tvIndex]);
      const aim = pos.clone().add(new THREE.Vector3(0, 0.4, 0)).addScaledVector(v3(car.body.v), 0.12);
      const dist = p.distanceTo(aim);
      cam.position.copy(p);
      const target = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, aim, new THREE.Vector3(0, 1, 0)));
      if (this.cut) cam.quaternion.copy(target); else cam.quaternion.slerp(target, 1 - Math.exp(-dt * 12));
      this.setFov(clamp(2 * Math.atan(7 / dist) * THREE.MathUtils.RAD2DEG, 4, 60));
      this.smoothPos.copy(cam.position);
    }
  }

  /** 衝線：機位在終點線後方、貼著地面往回拍，看得到龍門、看台和衝過來的車；車子經過後跟著轉過去 */
  finishShot(view, car, track, ground) {
    const f = this.finish, cam = this.cam, V = THREE.Vector3;
    if (!f.pos) {
      const i = track.wrap(track.startIndex + Math.round(46 / track.step)), c = track.center[i], L = track.left[i], d = f.side * (track.halfWidth + 1.6);
      f.pos = new V(c.x + L.x * d, 0, c.z + L.z * d);
      const y = ground.heightAt(f.pos.x, c.y + 3, f.pos.z); f.pos.y = (y === null ? c.y : y) + 0.7;
      const s = track.center[track.startIndex]; f.gate = new V(s.x, s.y + 3.1, s.z);
      this.cut = true;
    }
    const at = view.root.position.clone().add(new V(0, 0.6, 0)), dist = at.distanceTo(f.pos);
    // 遠的時候以龍門為主，靠近後交給車子
    const near = THREE.MathUtils.smoothstep(-dist, -62, -20), aim = f.gate.clone().lerp(at, 0.35 + 0.65 * near);
    cam.position.copy(f.pos); cam.up.set(0, 1, 0); cam.lookAt(aim);
    this.setFov(THREE.MathUtils.lerp(19, 40, near));
    this.zoom = cam.fov; this.smoothPos.copy(cam.position); this.smoothQ.copy(cam.quaternion);
  }

  /** 導播：車載、貼地長鏡頭、側拍、空拍輪流切，像電視轉播 */
  direct(dt, pos, q, fwd, car, track, ground, shake) {
    const cam = this.cam, V = THREE.Vector3, v = v3(car.body.v), flat = fwd.clone().setY(0).normalize(), right = new V(-flat.z, 0, flat.x);
    this.shotT -= dt;
    const rel = this.spot ? pos.clone().sub(this.spot) : null, kind0 = this.shot < 0 ? '' : SHOTS[this.shot][0];
    const passed = rel && (kind0 === 'front' ? rel.dot(this.dir) > -24 : kind0 === 'side' && (rel.dot(this.dir) > 55));
    if (this.shot < 0 || this.shotT <= 0 || passed || (rel && rel.length() > 320)) {
      this.shot = (this.shot + 1) % SHOTS.length; this.shotT = SHOTS[this.shot][1]; this.cut = true; this.spot = null;
      const kind = SHOTS[this.shot][0];
      if (kind === 'front' || kind === 'side') {
        // 固定機位：架在前方賽道旁的護牆邊，離地很低
        const here = track.project(pos, { v: -1 }).index, sp = Math.max(25, car.speed);
        let ahead = Math.round((kind === 'front' ? sp * 2.5 : sp * 1.7) / track.step);
        while (ahead * track.step > 24 && !clearView(track, here, ahead)) ahead -= 3;
        const i = track.wrap(here + ahead), c = track.center[i], L = track.left[i], F = track.center[track.wrap(i + 3)];
        // 從最遠處往回找，直到中間沒有護牆擋著；太近就改拍追車鏡頭
        const inside = track.center[track.wrap(here)], s = (inside.x - c.x) * L.x + (inside.z - c.z) * L.z > 0 ? 1 : -1; // 彎道內側才看得到來車
        const side = kind === 'front' ? s : -s, wall = side > 0 ? track.wallLeft[i] : track.wallRight[i]; // 一定在圍網裡面，不會隔著網子拍
        const d = side * Math.min(track.halfWidth + (kind === 'front' ? 1.3 : 2.6), wall - 0.9);
        this.spot = new V(c.x + L.x * d, c.y + 1, c.z + L.z * d);
        const gy = ground.heightAt(this.spot.x, c.y + 3, this.spot.z);
        this.spot.y = (gy === null ? c.y : gy) + (kind === 'front' ? 0.75 : 1.1);
        this.dir = new V(F.x - c.x, 0, F.z - c.z).normalize();
      }
    }
    const kind = SHOTS[this.shot][0], aim = pos.clone().add(new V(0, 0.55, 0)), up = new V(0, 1, 0);
    let fov = 40, k = 12;
    const target = new THREE.Quaternion();
    const look = (from, to) => { cam.position.copy(from); target.setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, up)); };
    if (kind === 'halo' || kind === 'wing') {
      const p = (kind === 'halo' ? new V(0, 1.15, 0.03) : new V(0, 1.02, 1.15)).applyQuaternion(q).add(pos).add(shake);
      cam.position.copy(p); target.copy(q);
      if (kind === 'wing') target.multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI)); // 往後看：尾翼與後車
      target.multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), kind === 'halo' ? -0.10 : -0.12));
      fov = kind === 'halo' ? 70 : 62; k = 30;
    } else if (kind === 'chase' || kind === 'tail') {
      const a = kind === 'chase' ? pos.clone().addScaledVector(flat, 9.5).addScaledVector(right, 3.2) : pos.clone().addScaledVector(flat, -13).addScaledVector(right, 4.4);
      a.y += kind === 'chase' ? 0.7 : 1.1; look(a.addScaledVector(shake, 2), aim); fov = kind === 'chase' ? 32 : 30; k = 40;
    } else if (kind === 'heli') {
      const a = pos.clone().addScaledVector(flat, 16).addScaledVector(right, 27); a.y += 40;
      look(a, aim.addScaledVector(flat, -7)); fov = 30; k = 40;
    } else {
      const dist = this.spot.distanceTo(pos);
      look(this.spot, aim.addScaledVector(v, 0.03).add(new V(0, kind === 'front' ? Math.min(2.2, dist * 0.02) : 0.3, 0)));
      fov = clamp(2 * Math.atan((kind === 'front' ? 5.2 : 3.6) / dist) * THREE.MathUtils.RAD2DEG, 5, 48); k = 16;
    }
    if (this.cut) { cam.quaternion.copy(target); this.zoom = fov; } else { cam.quaternion.slerp(target, 1 - Math.exp(-dt * k)); this.zoom += (fov - this.zoom) * (1 - Math.exp(-dt * 14)); }
    this.setFov(this.zoom);
    this.smoothPos.copy(cam.position); this.smoothQ.copy(cam.quaternion);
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
