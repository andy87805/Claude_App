// 鏡頭：四種比賽視角（C 切換、滾輪縮放）與選單運鏡。視角怎麼算在 shots.js
import * as THREE from 'three';
import { CAMERA_MODES, FOV, lerp, clamp, matchShot, replayShot } from './shots.js';

export { CAMERA_MODES, CAMERA_NAMES } from './shots.js';

/** @param options {fov, shake} 使用者設定，會即時生效 */
export function createDirector(camera, options = { fov: FOV, shake: true }) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  const rate = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }; // 彈簧目前的速度
  let yaw = 0, pitch = 0, fov = FOV, first = true, near = false, shake = 0, t = 0;
  let mode = 'dynamic', zoom = 1;

  /** 臨界阻尼彈簧：起步慢、不會衝過頭（量測：原作的鏡頭是這樣動的） */
  function spring(key, now, goal, w, dt) {
    const e = Math.exp(-w * dt), d = now - goal, c = rate[key] + w * d;
    rate[key] = (rate[key] - w * c * dt) * e;
    return goal + (d + c * dt) * e;
  }

  function place(nextFov, k) {
    fov = lerp(fov, nextFov, k);
    camera.position.copy(pos);
    if (shake > 0.001) {
      camera.position.x += Math.sin(t * 71) * shake * 0.06;
      camera.position.y += Math.sin(t * 93 + 1) * shake * 0.05;
    }
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  /** @param w {xz, y, turn} 彈簧的快慢 */
  function chase(shot, w, dt) {
    const dx = shot.look.x - shot.pos.x, dy = shot.look.y - shot.pos.y, dz = shot.look.z - shot.pos.z;
    const goalYaw = Math.atan2(dz, dx), goalPitch = Math.atan2(dy, Math.hypot(dx, dz));
    if (first) {
      pos.copy(shot.pos); yaw = goalYaw; pitch = goalPitch; fov = shot.fov;
      for (const k in rate) rate[k] = 0;
      // 轉場之後從近一點的地方開始往後拉
      if (near) { pos.x += Math.cos(yaw) * 1.3; pos.z += Math.sin(yaw) * 1.3; pos.y -= 1.5; }
      first = near = false;
    } else {
      pos.set(spring('x', pos.x, shot.pos.x, w.xz, dt), spring('y', pos.y, shot.pos.y, w.y, dt), spring('z', pos.z, shot.pos.z, w.xz, dt));
      const turn = Math.atan2(Math.sin(goalYaw - yaw), Math.cos(goalYaw - yaw));
      yaw = spring('yaw', yaw, yaw + turn, w.turn, dt);
      pitch = spring('pitch', pitch, goalPitch, w.turn, dt);
    }
    look.set(pos.x + Math.cos(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z + Math.sin(yaw) * Math.cos(pitch));
    place(shot.fov, 1 - Math.exp(-dt * 8));
  }

  function apply(shot, k) {
    if (first) k = 1;
    first = false;
    pos.lerp(shot.pos, k); look.lerp(shot.look, k);
    place(shot.fov, k);
  }

  return {
    /** 下一格直接跳到定位。@param close 從近一點的地方開始往後拉 */
    cut(close = false) { first = true; near = close; },
    shake(v) { if (options.shake) shake = Math.max(shake, v); },
    get mode() { return mode; },
    set mode(m) { mode = CAMERA_MODES.includes(m) ? m : 'dynamic'; first = true; },
    cycle() { this.mode = CAMERA_MODES[(CAMERA_MODES.indexOf(mode) + 1) % CAMERA_MODES.length]; return mode; },
    zoom(step) { zoom = clamp(zoom * 1.08 ** step, 0.6, 1.6); },
    /** @param ctx 見 matchShot */
    follow(ctx, dt) {
      t += dt;
      shake *= Math.exp(-dt * 9);
      const shot = matchShot(mode, { ...ctx, zoom });
      shot.fov += options.fov - FOV;
      chase(shot, mode === 'action' ? { xz: 24, y: 18, turn: 28 } : { xz: 9, y: 5.5, turn: 7.7 }, dt); // 量測：9、5.5、7.3～8.1
    },
    /** 即時重播 */
    replay(ball, close, side, dt) {
      t += dt;
      chase(replayShot(ball, close, side), { xz: 9, y: 6, turn: 14 }, dt);
    },
    /** 選單背景：在幾個機位之間慢慢移動 */
    cinematic(dt, ball) {
      t += dt;
      const T = 9, k = Math.floor(t / T) % 4, u = (t % T) / T;
      if (u < dt / T * 1.5) first = true;
      const shots = [
        { pos: { x: lerp(-9.5, -6.5, u), y: 1.25, z: lerp(5.6, 6.4, u) }, look: { x: -1.5, y: 1.5, z: 0 }, fov: 42 },
        { pos: { x: lerp(-3, 3, u), y: lerp(5.4, 4.6, u), z: 8.3 }, look: { x: lerp(-1, 1, u), y: 1, z: 0 }, fov: 50 },
        { pos: { x: 15.2, y: lerp(3.4, 2.5, u), z: lerp(-3, 3, u) }, look: { x: 0, y: 1.4, z: 0 }, fov: 44 },
        { pos: { x: lerp(1.6, 2.8, u), y: 0.8, z: -6.0 }, look: { x: ball.x * 0.3 - 1, y: 1.2 + ball.y * 0.15, z: 0 }, fov: 54 },
      ];
      apply(shots[k], 1 - Math.exp(-dt * 3));
    },
    /** 固定機位（結算、開發截圖） */
    still(shot) { first = true; apply(shot, 1); },
  };
}
