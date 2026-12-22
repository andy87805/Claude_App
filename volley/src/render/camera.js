// 鏡頭：跟隨、好球特寫、選單運鏡。shot() 是純函式，方便測試
import * as THREE from 'three';

const BACK = 5.6, HEIGHT = 3.0;
const lerp = (a, b, t) => a + (b - a) * t;

/** 跟隨鏡頭的位置與注視點 */
export function followShot(target, team, ball) {
  const s = team === 0 ? -1 : 1; // 所在側；網在 x = 0
  const bx = ball ? ball.x : 0, by = ball ? ball.y : 1.4, bz = ball ? ball.z : 0;
  return {
    pos: { x: Math.max(-17, Math.min(17, target.x + s * BACK)), y: HEIGHT + Math.max(0, target.y) * 0.35, z: target.z * 0.72 },
    look: { x: lerp(target.x - s * 4.2, bx, 0.25), y: 1.35 + Math.min(1.6, Math.max(0, by - 2.5) * 0.28), z: lerp(target.z * 0.5, bz, 0.35) },
    fov: 52,
  };
}

/** 好球特寫：貼近擊球者側後方、由下往上，朝擊球方向看 */
export function closeUpShot(hitter, team, ball) {
  const s = team === 0 ? -1 : 1;
  const side = hitter.z > 0 ? -1 : 1; // 往場內側擺，才不會撞到看台
  return {
    pos: { x: hitter.x + s * 1.9, y: Math.max(0.7, hitter.y + 0.75), z: hitter.z + side * 1.75 },
    look: { x: lerp(hitter.x, ball.x, 0.35), y: lerp(hitter.y + 1.5, ball.y, 0.35), z: lerp(hitter.z, ball.z, 0.35) },
    fov: 46,
  };
}

export function createDirector(camera) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  let fov = 52, first = true, shake = 0, t = 0;
  let close = null; // { hitter, team, left, total }

  function apply(shot, k) {
    if (first) k = 1;
    first = false;
    pos.lerp(shot.pos, k);
    look.lerp(shot.look, k);
    fov = lerp(fov, shot.fov, k);
    camera.position.copy(pos);
    if (shake > 0.001) {
      camera.position.x += Math.sin(t * 71) * shake * 0.09;
      camera.position.y += Math.sin(t * 93 + 1) * shake * 0.07;
    }
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  return {
    cut() { first = true; close = null; },
    shake(v) { shake = Math.max(shake, v); },
    /** 好球特寫 seconds 秒（真實時間） */
    closeUp(hitter, team, seconds) { close = { hitter: { ...hitter }, team, left: seconds }; },
    get inCloseUp() { return !!close; },
    follow(target, team, dt, ball) {
      t += dt;
      shake *= Math.exp(-dt * 7);
      if (close) {
        close.left -= dt;
        apply(closeUpShot(close.hitter, close.team, ball), 1 - Math.exp(-dt * 16));
        if (close.left <= 0) close = null;
        return;
      }
      apply(followShot(target, team, ball), 1 - Math.exp(-dt * 5));
    },
    /** 選單背景：在幾個機位之間慢慢移動 */
    cinematic(dt, ball) {
      t += dt;
      const T = 9, k = Math.floor(t / T) % 4, u = (t % T) / T;
      if (u < dt / T * 1.5) first = true;
      const shots = [
        { pos: { x: lerp(-9.5, -6.5, u), y: 1.25, z: lerp(5.6, 6.4, u) }, look: { x: -1.5, y: 1.9, z: 0 }, fov: 42 },
        { pos: { x: lerp(-3, 3, u), y: lerp(5.4, 4.6, u), z: 8.3 }, look: { x: lerp(-1, 1, u), y: 1.3, z: 0 }, fov: 50 },
        { pos: { x: 15.2, y: lerp(3.4, 2.5, u), z: lerp(-3, 3, u) }, look: { x: 0, y: 1.8, z: 0 }, fov: 44 },
        { pos: { x: lerp(1.6, 2.8, u), y: 0.8, z: -6.0 }, look: { x: ball.x * 0.3 - 1, y: 1.6 + ball.y * 0.15, z: 0 }, fov: 54 },
      ];
      apply(shots[k], 1 - Math.exp(-dt * 3));
    },
    /** 固定機位（結算、開發截圖） */
    still(shot) { first = true; apply(shot, 1); },
  };
}
