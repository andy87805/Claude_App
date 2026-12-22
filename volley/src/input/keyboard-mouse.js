// 鍵盤＋滑鼠 → Command
// WASD 依鏡頭水平朝向移動；滑鼠投射到地面＝瞄準點；左鍵擊球（按住蓄力發球）；
// 空白鍵起跳；右鍵魚躍；Shift 衝刺。
import * as THREE from 'three';
import { emptyCommand } from '../sim/player.js';
import { moveAxes, isSprint } from './keys.js';

export function createInput(canvas) {
  const codes = new Set();
  const edges = { hit: false, jump: false, dive: false };
  let mouseDown = false;
  const ndc = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  const lastAim = { x: 5, z: 0 };
  const forward = new THREE.Vector3(1, 0, 0);
  const off = new AbortController();
  const on = (target, type, fn, opt = {}) => target.addEventListener(type, fn, { ...opt, signal: off.signal });

  const release = () => {
    codes.clear(); mouseDown = false;
    edges.hit = edges.jump = edges.dive = false;
  };
  const track = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  on(window, 'keydown', (e) => {
    if (e.code === 'Space') { if (!e.repeat) edges.jump = true; e.preventDefault(); }
    if (e.code.startsWith('Arrow')) e.preventDefault();
    codes.add(e.code);
  });
  on(window, 'keyup', (e) => codes.delete(e.code));
  on(window, 'mousemove', track);
  on(canvas, 'mousedown', (e) => {
    track(e);
    if (e.button === 0) { mouseDown = true; edges.hit = true; }
    if (e.button === 2) edges.dive = true;
  });
  on(window, 'mouseup', (e) => { if (e.button === 0) mouseDown = false; });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(window, 'blur', release);

  return {
    /**
     * 讀取這一刻的操作；邊緣觸發（按下那一刻）只回報一次
     * @param frozen 特寫鏡頭期間為 true：方向與瞄準點維持特寫前的狀態
     */
    sample(camera, frozen = false) {
      const cmd = emptyCommand();
      if (!frozen) {
        camera.getWorldDirection(forward);
        forward.y = 0;
        if (forward.lengthSq() < 1e-6) forward.set(1, 0, 0);
        forward.normalize();
        ray.setFromCamera(ndc, camera);
        if (ray.ray.intersectPlane(ground, hitPoint)) {
          lastAim.x = THREE.MathUtils.clamp(hitPoint.x, -14, 14);
          lastAim.z = THREE.MathUtils.clamp(hitPoint.z, -9, 9);
        }
      }
      const a = moveAxes(codes);
      const mx = forward.x * a.forward - forward.z * a.right, mz = forward.z * a.forward + forward.x * a.right;
      const l = Math.hypot(mx, mz);
      if (l > 0) cmd.move = { x: mx / l, z: mz / l };
      cmd.sprint = isSprint(codes);
      cmd.hitHeld = mouseDown;
      cmd.hit = edges.hit;
      cmd.jump = edges.jump;
      cmd.dive = edges.dive;
      edges.hit = edges.jump = edges.dive = false;
      cmd.aim = { ...lastAim };
      return cmd;
    },
    release,
    dispose() { off.abort(); },
  };
}
