// 測試共用：用 track.json 產生近似的賽道路面、車輪位置
import { V3 } from '../js/math.js';
import { Ground } from '../js/physics/ground.js';
import { SURFACES } from '../js/physics/spec.js';

export const HUBS = [new V3(-0.8, 0.36, 1.8), new V3(0.8, 0.36, 1.8), new V3(-0.78, 0.36, -1.8), new V3(0.78, 0.36, -1.8)];

/** 用中心線、護牆距離、傾斜度產生路面（近似 Blender 的路面網格）；路寬外是草地 */
export function trackGround(track) {
  const n = track.count;
  const road = [], grass = [];
  const pt = (i, d) => {
    const c = track.center[i], l = track.left[i];
    const tb = Math.tan(track.bank[i]);
    return [c.x + l.x * d, c.y - d * tb, c.z + l.z * d];
  };
  const hw = track.halfWidth;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ds = [-track.wallRight[i] - 1, -hw - 1, 0, hw + 1, track.wallLeft[i] + 1];
    const dsj = [-track.wallRight[j] - 1, -hw - 1, 0, hw + 1, track.wallLeft[j] + 1];
    for (let k = 0; k < ds.length - 1; k++) {
      const a = pt(i, ds[k]), b = pt(j, dsj[k]), c = pt(j, dsj[k + 1]), d = pt(i, ds[k + 1]);
      (k === 0 || k === 3 ? grass : road).push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return new Ground([
    { positions: new Float32Array(road), index: null, surface: SURFACES.asphalt },
    { positions: new Float32Array(grass), index: null, surface: SURFACES.grass },
  ]);
}
