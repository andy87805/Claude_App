// 鍵盤＋滑鼠 → Command
// 哪個鍵做什麼看 options.keys（bindings.js，玩家可以改）；滾輪固定是縮放
import * as THREE from 'three';
import { emptyCommand } from '../sim/player.js';
import { moveAxes, isStrafe, createSprint, shoutOf } from './keys.js';
import { DEFAULT_KEYS, has, isDown } from './bindings.js';

const EDGES = () => ({ hit: false, set: false, dive: false, call: false, shout: 0 });

/** @param onView {cycle(), zoom(step)} 鏡頭操作 @param options 玩家設定（keys、doubleTap、sprintToggle） */
export function createInput(canvas, onView = {}, options = {}) {
  const codes = new Set(); // 正按著的鍵，滑鼠鍵也算
  const keys = () => options.keys ?? DEFAULT_KEYS;
  const sprint = createSprint(undefined, options);
  let edges = EDGES();
  let enabled = true; // 暫停時關掉，方向鍵與 Tab 才能操作設定面板
  const pointer = { x: innerWidth / 2, y: innerHeight * 0.4 };
  const ndc = new THREE.Vector2(0, 0.2);
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  const lastAim = { x: 5, z: 0 };
  const forward = new THREE.Vector3(1, 0, 0);
  const off = new AbortController();
  const on = (target, type, fn, opt = {}) => target.addEventListener(type, fn, { ...opt, signal: off.signal });

  const release = () => {
    codes.clear(); sprint.reset();
    edges = EDGES();
  };
  const track = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX; pointer.y = e.clientY;
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  /** 按下一個鍵（鍵盤或滑鼠都走這裡，所以滑鼠鍵也能衝刺、跳躍） */
  const press = (code, time) => {
    const k = keys();
    sprint.press(code, time);
    if (has(k, 'hit', code)) edges.hit = true;
    if (has(k, 'dive', code)) edges.dive = true;
    if (has(k, 'set', code)) edges.set = true;
    if (has(k, 'reset', code)) edges.call = true;
    if (has(k, 'camera', code)) onView.cycle?.();
    edges.shout = shoutOf(code, k) || edges.shout;
    codes.add(code);
  };
  on(window, 'keydown', (e) => {
    if (!enabled) return;
    if (e.code !== 'F12') e.preventDefault(); // 比賽中按鍵都是遊戲的，不讓瀏覽器拿去當快速鍵
    if (!e.repeat) press(e.code, e.timeStamp / 1000);
  });
  on(window, 'keyup', (e) => codes.delete(e.code));
  on(window, 'mousemove', track);
  on(canvas, 'mousedown', (e) => {
    if (!enabled) return;
    track(e);
    if (e.button) e.preventDefault(); // 中鍵的自動捲動、側鍵的上一頁
    press(`Mouse${e.button}`, e.timeStamp / 1000);
  });
  on(window, 'mouseup', (e) => { if (e.button > 2) e.preventDefault(); codes.delete(`Mouse${e.button}`); });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'wheel', (e) => { onView.zoom?.(Math.sign(e.deltaY)); e.preventDefault(); }, { passive: false });
  on(window, 'blur', release);

  return {
    pointer, ndc,
    /** 讀取這一刻的操作；邊緣觸發（按下那一刻）只回報一次 */
    sample(camera) {
      const cmd = emptyCommand();
      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 1e-6) forward.set(1, 0, 0);
      forward.normalize();
      // 鏡頭大致朝著球場長邊時，W 就是正前方，不會因為鏡頭微轉而走歪
      if (Math.abs(forward.z) < 0.2) forward.set(Math.sign(forward.x), 0, 0);
      if (Math.abs(forward.x) < 0.2) forward.set(0, 0, Math.sign(forward.z));
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(ground, hitPoint)) {
        lastAim.x = THREE.MathUtils.clamp(hitPoint.x, -14, 14);
        lastAim.z = THREE.MathUtils.clamp(hitPoint.z, -9, 9);
      }
      const k = keys(), a = moveAxes(codes, k);
      const mx = forward.x * a.forward - forward.z * a.right, mz = forward.z * a.forward + forward.x * a.right;
      const l = Math.hypot(mx, mz);
      if (l > 0) cmd.move = { x: mx / l, z: mz / l };
      Object.assign(cmd, edges, {
        sprint: sprint.active(codes), strafe: isStrafe(codes, k), jump: isDown(k, 'jump', codes),
        hitHeld: isDown(k, 'hit', codes), setHeld: isDown(k, 'set', codes), diveHeld: isDown(k, 'dive', codes), aim: { ...lastAim },
      });
      edges = EDGES();
      return cmd;
    },
    release,
    enable(on) { enabled = on; release(); },
    dispose() { off.abort(); },
  };
}
