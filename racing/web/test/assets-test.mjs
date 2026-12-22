// 資源檢查：車輛命名、車輪位置（物理不能變）、各 LOD 面數、賽道設施模板、下載量
//   node racing/web/test/assets-test.mjs
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { gltfInfo, nodeTris } from './gltf-info.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = join(ROOT, 'assets', 'models');
const BUDGET_BYTES = 26e6; // 寫實改版的下載量上限（連同程式整包 ≤ 30 MB，見 docs/superpowers/specs/2026-12-22-photoreal-design.md）

let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };

// ---- 車
const car = gltfInfo(join(MODELS, 'car.gltf.json'));
for (const n of ['Body', 'Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR', 'DRS_Flap', 'SteeringWheel', 'CarMid', 'CarLOD']) {
  check(car.nodes.has(n), `車模型有 ${n}`);
}
// Blender 轂心 (x, y, z) → glTF Y-up (x, z, −y)
const HUBS = { Wheel_FL: [-0.80, 1.80, 0.36], Wheel_FR: [0.80, 1.80, 0.36], Wheel_RL: [-0.78, -1.80, 0.36], Wheel_RR: [0.78, -1.80, 0.36] };
for (const [name, [x, y, z]] of Object.entries(HUBS)) {
  const t = car.nodes.get(name)?.translation || [NaN, NaN, NaN];
  const err = Math.max(Math.abs(t[0] - x), Math.abs(t[1] - z), Math.abs(t[2] + y));
  check(err < 1e-3, `${name} 轂心位置不變（誤差 ${(err * 1000).toFixed(2)} mm）`);
}
let full = 0;
for (const name of car.nodes.keys()) if (name !== 'CarMid' && name !== 'CarLOD') full += nodeTris(car, name);
check(full >= 150000 && full <= 215000, `完整版三角形數 ${full} 在 150,000–215,000（座艙細節加多，完整版只在 18 m 內使用）`);
const mid = nodeTris(car, 'CarMid'), lod = nodeTris(car, 'CarLOD');
check(mid > 0 && mid <= 45000, `CarMid 三角形數 ${mid} ≤ 45,000`);
check(lod > 0 && lod <= 12000, `CarLOD 三角形數 ${lod} ≤ 12,000`);
const lodNode = car.nodes.get('CarLOD');
check(lodNode && lodNode.mesh !== undefined && car.meshPrims.get(car.meshes[lodNode.mesh].name) === 1, 'CarLOD 只有一個 primitive（單一材質）');

// ---- 賽道
const track = gltfInfo(join(MODELS, 'track.gltf.json'));
const names = [...track.nodes.keys()];
for (const p of ['Prop_Billboard', 'Prop_MarshalPost', 'Prop_TyreStack', 'Prop_TecPro', 'Prop_FencePanel', 'Prop_CameraTower',
  'Prop_DistanceBoard', 'Prop_LightPanel', 'Prop_SausageKerb', 'PitComplex', 'TimingTower', 'Arch']) {
  check(names.some((n) => n === p || n.startsWith(p + '.')), `賽道模型有 ${p}`);
}
check(names.some((n) => /^Grandstand_\d/.test(n)), '賽道模型有 Grandstand_*');

// ---- 下載量
const bytes = +execSync(`du -sb "${join(ROOT, 'assets')}"`).toString().split(/\s/)[0];
check(bytes <= BUDGET_BYTES, `assets 大小 ${(bytes / 1e6).toFixed(2)} MB ≤ ${BUDGET_BYTES / 1e6} MB`);

console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
