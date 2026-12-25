// 鏡頭：四種比賽視角（C 切換、滾輪縮放）與選單運鏡。視角怎麼算在 shots.js
import * as THREE from 'three';
import { CAMERA_MODES, FOV, lerp, clamp, matchShot } from './shots.js';

export { CAMERA_MODES, CAMERA_NAMES } from './shots.js';

/** @param options {fov, shake} 使用者設定，會即時生效 */
export function createDirector(camera, options = { fov: FOV, shake: true }) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  let fov = FOV, first = true, shake = 0, t = 0;
  let mode = 'dynamic', zoom = 1;

  function apply(shot, k, ky = k, kl = k) {
    if (first) k = ky = kl = 1;
    first = false;
    pos.set(lerp(pos.x, shot.pos.x, k), lerp(pos.y, shot.pos.y, ky), lerp(pos.z, shot.pos.z, k));
    look.lerp(shot.look, kl);
    fov = lerp(fov, shot.fov, k);
    camera.position.copy(pos);
    if (shake > 0.001) {
      camera.position.x += Math.sin(t * 71) * shake * 0.06;
      camera.position.y += Math.sin(t * 93 + 1) * shake * 0.05;
    }
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  return {
    cut() { first = true; },
    shake(v) { if (options.shake) shake = Math.max(shake, v); },
    get mode() { return mode; },
    set mode(m) { mode = CAMERA_MODES.includes(m) ? m : 'dynamic'; first = true; },
    cycle() { this.mode = CAMERA_MODES[(CAMERA_MODES.indexOf(mode) + 1) % CAMERA_MODES.length]; return mode; },
    zoom(step) { zoom = clamp(zoom * 1.08 ** step, 0.6, 1.6); },
    /** @param ctx 見 matchShot */
    follow(ctx, dt) {
      t += dt;
      shake *= Math.exp(-dt * 9);
      const jumping = ctx.target.y > 0.02;
      const shot = matchShot(mode, { ...ctx, zoom });
      shot.fov += options.fov - FOV;
      apply(shot, 1 - Math.exp(-dt * (mode === 'action' ? 12 : 6)), 1 - Math.exp(-dt * (jumping || mode === 'action' ? 9 : 3)), 1 - Math.exp(-dt * (mode === 'action' ? 14 : 6)));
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
