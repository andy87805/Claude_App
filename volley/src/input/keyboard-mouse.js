// 鍵盤＋滑鼠 → Command
// WASD 依鏡頭水平朝向移動；滑鼠投射到地面＝瞄準點；左鍵擊球（按住蓄力發球）；
// 空白鍵起跳；右鍵魚躍；Shift 衝刺。
import * as THREE from 'three';
import { emptyCommand } from '../sim/player.js';

export function createInput(canvas) {
  const keys = new Set();
  const edges = { hit: false, jump: false, dive: false };
  let mouseDown = false;
  const ndc = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  const lastAim = { x: 5, z: 0 };

  const onKeyDown = (e) => {
    const k = e.key.toLowerCase();
    if (k === ' ') { if (!e.repeat) edges.jump = true; e.preventDefault(); }
    keys.add(k);
  };
  const onKeyUp = (e) => keys.delete(e.key.toLowerCase());
  const onMouseMove = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  const onMouseDown = (e) => {
    onMouseMove(e);
    if (e.button === 0) { mouseDown = true; edges.hit = true; }
    if (e.button === 2) edges.dive = true;
  };
  const onMouseUp = (e) => { if (e.button === 0) mouseDown = false; };
  const onContext = (e) => e.preventDefault();
  const onBlur = () => {
    keys.clear(); mouseDown = false;
    edges.hit = edges.jump = edges.dive = false;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContext);
  window.addEventListener('blur', onBlur);

  return {
    /** 讀取這一刻的操作；邊緣觸發（按下那一刻）只回報一次 */
    sample(camera) {
      const cmd = emptyCommand();
      // 鏡頭水平前方與右方
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      f.y = 0;
      if (f.lengthSq() < 1e-6) f.set(1, 0, 0);
      f.normalize();
      const rx = -f.z, rz = f.x;
      let fw = 0, rt = 0;
      if (keys.has('w')) fw += 1;
      if (keys.has('s')) fw -= 1;
      if (keys.has('d')) rt += 1;
      if (keys.has('a')) rt -= 1;
      const mx = f.x * fw + rx * rt, mz = f.z * fw + rz * rt;
      const l = Math.hypot(mx, mz);
      if (l > 0) cmd.move = { x: mx / l, z: mz / l };
      cmd.sprint = keys.has('shift');
      cmd.hitHeld = mouseDown;
      cmd.hit = edges.hit;
      cmd.jump = edges.jump;
      cmd.dive = edges.dive;
      edges.hit = edges.jump = edges.dive = false;

      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(ground, hitPoint)) {
        lastAim.x = THREE.MathUtils.clamp(hitPoint.x, -14, 14);
        lastAim.z = THREE.MathUtils.clamp(hitPoint.z, -9, 9);
      }
      cmd.aim = { ...lastAim };
      return cmd;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('contextmenu', onContext);
      window.removeEventListener('blur', onBlur);
    },
  };
}
