// 跟隨鏡頭：在球員身後、看向網子，平滑跟隨
import * as THREE from 'three';

const BACK = 6;
const HEIGHT = 3.2;

export function createFollowCamera(camera) {
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let first = true;
  return {
    /** @param {{pos:{x,y,z}}} target 跟隨對象  @param {number} team  @param {number} dt  @param {{x,y,z}} [ball] */
    update(target, team, dt, ball) {
      const s = team === 0 ? -1 : 1; // 所在側；網在 x=0
      const tx = target.pos.x, tz = target.pos.z;
      const wantPos = new THREE.Vector3(tx + s * BACK, HEIGHT, tz * 0.6);
      // 看向網子方向，並稍微偏向球
      const bx = ball ? ball.x : 0, bz = ball ? ball.z : 0;
      const wantLook = new THREE.Vector3(THREE.MathUtils.lerp(tx - s * 4, bx, 0.25), 1.4, THREE.MathUtils.lerp(tz * 0.4, bz, 0.35));
      const k = first ? 1 : 1 - Math.exp(-dt * 4);
      first = false;
      pos.lerp(wantPos, k);
      look.lerp(wantLook, k);
      camera.position.copy(pos);
      camera.lookAt(look);
    },
  };
}
