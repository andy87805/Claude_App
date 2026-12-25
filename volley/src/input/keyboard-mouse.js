// 鍵盤＋滑鼠 → Command
// WASD 移動、Ctrl 或連按兩下衝刺、Shift 面向準星側移、空白鍵蓄力跳、
// 左鍵接球／蓄力扣球、E 舉球、右鍵魚躍／攔網、R 重新拿球、C 換鏡頭、滾輪縮放、1–9 快速語音
import * as THREE from 'three';
import { emptyCommand } from '../sim/player.js';
import { moveAxes, isStrafe, createSprint, shoutOf } from './keys.js';

const EDGES = () => ({ hit: false, set: false, dive: false, call: false, shout: 0 });

/** @param onView {cycle(), zoom(step)} 鏡頭操作 */
export function createInput(canvas, onView = {}, options = undefined) {
  const codes = new Set();
  const sprint = createSprint(undefined, options);
  let edges = EDGES();
  let left = false, right = false;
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
    left = right = false;
    edges = EDGES();
  };
  const track = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX; pointer.y = e.clientY;
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  on(window, 'keydown', (e) => {
    // 遊戲用到 Ctrl：擋掉 Ctrl+S、Ctrl+D 這類瀏覽器快速鍵（Ctrl+W 只有 exe 的全螢幕擋得住，所以另有連按衝刺）
    if (e.code === 'Space' || e.code.startsWith('Arrow') || (e.ctrlKey && /^Key[ASDECR]$|^Digit/.test(e.code))) e.preventDefault();
    if (!e.repeat) {
      sprint.press(e.code, e.timeStamp / 1000);
      if (e.code === 'KeyE') edges.set = true;
      if (e.code === 'KeyR') edges.call = true;
      if (e.code === 'KeyC') onView.cycle?.();
      edges.shout = shoutOf(e.code) || edges.shout;
    }
    codes.add(e.code);
  });
  on(window, 'keyup', (e) => codes.delete(e.code));
  on(window, 'mousemove', track);
  on(canvas, 'mousedown', (e) => {
    track(e);
    if (e.button === 0) { left = true; edges.hit = true; }
    if (e.button === 2) { right = true; edges.dive = true; }
  });
  on(window, 'mouseup', (e) => { if (e.button === 0) left = false; if (e.button === 2) right = false; });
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
      const a = moveAxes(codes);
      const mx = forward.x * a.forward - forward.z * a.right, mz = forward.z * a.forward + forward.x * a.right;
      const l = Math.hypot(mx, mz);
      if (l > 0) cmd.move = { x: mx / l, z: mz / l };
      Object.assign(cmd, edges, {
        sprint: sprint.active(codes), strafe: isStrafe(codes), jump: codes.has('Space'),
        hitHeld: left, setHeld: codes.has('KeyE'), diveHeld: right, aim: { ...lastAim },
      });
      edges = EDGES();
      return cmd;
    },
    release,
    dispose() { off.abort(); },
  };
}
