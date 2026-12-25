import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backdropCost, detailLimits, nearDetail, blendMood, gazeOffset, mergeMorphing, MORPHS } from '../src/render/hero-logic.js';

test('精細模型：靠近才用，切換有緩衝不會閃爍', () => {
  assert.equal(nearDetail(3, false, 5), true);
  assert.equal(nearDetail(5.2, false, 5), false);
  assert.equal(nearDetail(5.2, true, 5), true); // 已經是精細版就多撐一點
  assert.equal(nearDetail(6, true, 5), false);
  assert.equal(nearDetail(0.5, true, 0), false); // 0 代表關閉
});

test('同時只有離鏡頭最近的人能在遠一點就用精細模型', () => {
  assert.deepEqual(detailLimits([7.9, 6.5, 12], 8), [5, 8, 5]);
  assert.deepEqual(detailLimits([2, 3], 3.2), [3.2, 3.2]); // 低、中畫質本來就只看近處
  assert.deepEqual(detailLimits([], 8), []);
  assert.deepEqual(detailLimits([3, 20], 40), [40, 40]); // 高畫質全場都用精細模型
});

test('場邊的人只是背景：離遠了不畫描邊與倒影，場上的人不受影響', () => {
  assert.deepEqual(backdropCost(9, true), { outline: false, reflect: false });
  assert.deepEqual(backdropCost(4, true), { outline: true, reflect: true });
  assert.deepEqual(backdropCost(9, false), { outline: true, reflect: true });
  assert.deepEqual(backdropCost(14, false), { outline: true, reflect: false });
});

test('表情平滑過渡，眨眼比其他表情快，最後會到位', () => {
  const w = [0, 0, 0, 0];
  blendMood(w, 'happy', 0.05);
  assert.ok(w[MORPHS.indexOf('happy')] > 0 && w[MORPHS.indexOf('happy')] < 1);
  const b = [0, 0, 0, 0];
  blendMood(b, 'blink', 0.05);
  assert.ok(b[MORPHS.indexOf('blink')] > w[MORPHS.indexOf('happy')]);
  for (let i = 0; i < 60; i++) blendMood(w, 'happy', 1 / 60);
  assert.ok(w[MORPHS.indexOf('happy')] > 0.98);
  for (let i = 0; i < 90; i++) blendMood(w, 'normal', 1 / 60);
  assert.ok(w.every((x) => x < 0.02));
});

test('眼球看向目標，且不會轉出眼眶', () => {
  const l = gazeOffset({ x: 1, y: 1.49, z: 2 });
  assert.ok(l.x > 0 && Math.abs(l.y) < 0.05);
  const far = gazeOffset({ x: 9, y: 9, z: 0.1 });
  assert.ok(far.x <= 0.55 && far.y <= 0.32);
  assert.deepEqual(gazeOffset({ x: 0, y: 1.5, z: -2 }), { x: 0, y: 0 }); // 在背後就看正前方
});

test('精細模型檔：部位、表情變形齊全，骨架與一般模型一致', () => {
  const read = (p) => {
    const b = readFileSync(new URL(`../assets/models/${p}`, import.meta.url));
    return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  };
  const hero = read('hero_aoi.glb'), base = read('player.glb');
  const joints = (g) => g.skins[0].joints.map((j) => g.nodes[j].name);
  assert.deepEqual(joints(hero), joints(base));
  const names = hero.meshes.map((m) => m.name);
  for (const n of ['Head', 'Bits', 'Eyes', 'Jersey', 'Shorts', 'Gear', 'Hair']) assert.ok(names.includes(n), n);
  for (const n of ['Head', 'Bits']) assert.deepEqual(hero.meshes.find((m) => m.name === n).extras.targetNames, MORPHS);
  const tris = (m) => m.primitives.reduce((s, p) => s + hero.accessors[p.indices].count / 3, 0);
  assert.ok(hero.meshes.reduce((s, m) => s + tris(m), 0) < 125000); // 面數上限，超過就會拖慢比賽畫面
  for (const a of hero.accessors) for (const v of [...(a.min ?? []), ...(a.max ?? [])]) assert.ok(Number.isFinite(v));
});

test('合併臉部零件時保留相對變形', () => {
  const part = () => ({ morphTargetsRelative: true });
  assert.equal(mergeMorphing(() => ({ morphTargetsRelative: false }), [part(), part()]).morphTargetsRelative, true);
});
