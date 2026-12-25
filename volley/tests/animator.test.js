// 用真正的動畫器與模型骨架跑一遍，檢查頭不會自己轉、腳步跟著移動方向、鏡頭震動會停
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { createShake } from '../src/render/shots.js';
import { stride, lookAngles, locomotionWeights } from '../src/render/action.js';

globalThis.self ??= globalThis;
registerHooks({
  resolve: (s, ctx, next) => next(s === 'three' ? new URL('../vendor/three/three.core.js', import.meta.url).href : s, ctx),
});
const THREE = await import('three');
const { createAnimator } = await import('../src/render/animator.js');

/** 從 player.glb 讀出骨架與動作（不需要瀏覽器） */
function load() {
  const f = readFileSync(new URL('../assets/models/player.glb', import.meta.url)), n = f.readUInt32LE(12);
  const j = JSON.parse(f.subarray(20, 20 + n)), bin = f.subarray(28 + n);
  const read = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const [width, get, one] = { 5126: [4, 'readFloatLE', 1], 5122: [2, 'readInt16LE', 32767] }[a.componentType];
    const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Float32Array.from({ length: a.count * size }, (_, k) => bin[get](at + k * width) / one);
  };
  const joints = j.skins[0].joints, bones = {}, byNode = new Map();
  for (const k of joints) {
    const b = new THREE.Bone(), s = j.nodes[k];
    b.name = s.name;
    b.position.fromArray(s.translation ?? [0, 0, 0]); b.quaternion.fromArray(s.rotation ?? [0, 0, 0, 1]);
    bones[s.name] = b; byNode.set(k, b);
  }
  const root = new THREE.Group();
  for (const k of joints) for (const c of j.nodes[k].children ?? []) if (byNode.has(c)) byNode.get(k).add(byNode.get(c));
  root.add(bones.Hips);
  const clips = j.animations.map((a) => new THREE.AnimationClip(a.name, -1, a.channels.filter((c) => byNode.has(c.target.node) && c.target.path !== 'scale').map((c) => {
    const s = a.samplers[c.sampler], rot = c.target.path === 'rotation';
    return new (rot ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`${byNode.get(c.target.node).name}.${rot ? 'quaternion' : 'position'}`, read(s.input), read(s.output));
  })));
  return { root, bones, clips };
}
const player = (o = {}) => ({ team: 0, state: 'idle', stateTime: 0, onGround: true, pos: { x: -3, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, facing: 0, hitKind: null, hitTime: -1, serveCharge: 0, jumpHold: 0, ...o });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const heading = (b) => { const e = b.matrixWorld.elements; return Math.atan2(e[10], e[8]); };

test('站著不動時頭不會自己轉', () => {
  const { root, bones, clips } = load(), a = createAnimator(root, bones, clips);
  const extra = { ready: true, lookAt: { x: 2, y: 3, z: 1.5 } };
  for (let i = 0; i < 120; i++) a.update(player(), 1 / 60, i / 60, extra);
  const from = heading(bones.Head);
  for (let i = 120; i < 600; i++) {
    a.update(player(), 1 / 60, i / 60, extra);
    assert.ok(Math.abs(wrap(heading(bones.Head) - from)) < 0.1, `第 ${i} 格轉了 ${wrap(heading(bones.Head) - from)}`);
  }
});

test('球繞著人飛一圈，頭也不會甩', () => {
  const { root, bones, clips } = load(), a = createAnimator(root, bones, clips);
  let last = null;
  for (let i = 0; i < 400; i++) {
    const t = i / 60, p = player();
    a.update(p, 1 / 60, t, { ready: true, lookAt: { x: p.pos.x + Math.cos(t * 3) * 2, y: 2, z: Math.sin(t * 3) * 2 } });
    const h = heading(bones.Head);
    if (last !== null) assert.ok(Math.abs(wrap(h - last)) * 60 < 14, `第 ${i} 格每秒 ${Math.abs(wrap(h - last)) * 60} 弧度`);
    last = h;
  }
});

test('往哪裡跑，身體就轉向哪裡', () => {
  for (const dir of [0, 1.2, Math.PI / 2, 2.6, -2]) {
    const { root, bones, clips } = load(), a = createAnimator(root, bones, clips);
    const p = player({ state: 'run', facing: dir, vel: { x: Math.cos(dir) * 3.8, y: 0, z: Math.sin(dir) * 3.8 } });
    for (let i = 0; i < 60; i++) a.update(p, 1 / 60, i / 60, { ready: true, lookAt: { x: 5, y: 2, z: 0 } });
    assert.ok(Math.abs(wrap(a.yaw - dir)) < 0.1, `${dir} → ${a.yaw}`);
  }
});

test('跑步時踩在地上的腳幾乎不滑，邊跑邊準備接球時腳也在動', () => {
  for (const extra of [{}, { anticipate: 'receive' }]) for (const side of [0, 1]) {
    const { root, bones, clips } = load(), a = createAnimator(root, bones, clips);
    const v = 3.8, p = player({ state: 'run', vel: { x: v, y: 0, z: 0 }, facing: side ? -Math.PI / 2 : 0 }), slip = [], angle = [];
    let last = null;
    for (let i = 0; i < 180; i++) {
      p.pos.x += v / 120;
      root.position.set(p.pos.x, 0, 0);
      a.update(p, 1 / 120, i / 120, extra);
      root.updateMatrixWorld(true);
      const feet = ['Left', 'Right'].map((s) => bones[`${s}ToeBase`].getWorldPosition(new THREE.Vector3()));
      angle.push(feet[0].x - feet[1].x);
      if (last && i > 60) feet.forEach((f, k) => { if (f.y < 0.045 && last[k].y < 0.045) slip.push(Math.abs(f.x - last[k].x) * 120); });
      last = feet;
    }
    assert.ok(Math.max(...angle) - Math.min(...angle) > 0.4, '腳沒有邁開');
    slip.sort((x, y) => x - y);
    if (!extra.anticipate && !side) assert.ok(slip.length > 5 && slip[slip.length >> 1] < 1.3, `滑動 ${slip[slip.length >> 1]} 公尺/秒，樣本 ${slip.length}`);
  }
});

test('步頻跟著速度走，頭的角度有上限', () => {
  const w = locomotionWeights(4, 0);
  assert.ok(stride(w, 5) > stride(w, 3));
  assert.equal(stride(locomotionWeights(0, 0), 0), 0);
  for (let d = -3.1; d < 3.1; d += 0.1) assert.ok(Math.abs(lookAngles({ x: Math.cos(d) * 3, y: 2, z: Math.sin(d) * 3 }, { x: 0, y: 1.3, z: 0 }, 0).yaw) <= 0.481);
  assert.deepEqual(lookAngles({ x: -3, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 0), { yaw: 0, pitch: 0, behind: true });
});

test('鏡頭震動很小，而且半秒內停下來', () => {
  const s = createShake();
  s.hit(1);
  let far = 0;
  for (let i = 0; i < 30; i++) { const o = s.step(1 / 60); far = Math.max(far, Math.hypot(o.x, o.y)); }
  assert.ok(far > 0.005 && far < 0.04, String(far));
  assert.deepEqual(s.step(1 / 60), { x: Math.sin(31 / 60 * 47) * 0, y: Math.sin(31 / 60 * 61 + 1) * 0 });
});
