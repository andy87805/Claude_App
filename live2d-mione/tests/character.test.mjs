import assert from 'node:assert/strict'; import { existsSync, readdirSync, readFileSync } from 'node:fs'; import test from 'node:test';
import { parseRigManifest } from 'banana-live2d-player'; import { layers } from '../art/layers.js';
const dir = new URL('../character/mione/', import.meta.url), rig = JSON.parse(readFileSync(new URL('rig.json', dir)));
test('引擎讀得懂綁定檔', () => assert.equal(parseRigManifest(rig, 'mione').parts.length, 44));
test('每個畫好的圖層都有綁定，順序也對', () => assert.deepEqual(rig.parts.map((p) => p.id), layers().map((l) => l.id)));
test('圖檔不多也不少', () => {
  for (const p of rig.parts) assert.ok(existsSync(new URL(p.src, dir)), p.src);
  assert.equal(readdirSync(new URL('parts/', dir)).length, rig.parts.length);
});
test('拆下來的圖層都有來源圖', () => {
  const info = JSON.parse(readFileSync(new URL('../art/cut/info.json', import.meta.url)));
  assert.deepEqual(Object.keys(info).sort(), layers().filter((l) => l.cut).map((l) => l.id).sort());
  for (const id of Object.keys(info)) assert.ok(existsSync(new URL(`../art/cut/${id}.png`, import.meta.url)), id);
});
test('貼圖邊長不超過引擎上限 2048', () => {
  for (const p of rig.parts) { const b = readFileSync(new URL(p.src, dir)); assert.ok(Math.max(b.readUInt32BE(16), b.readUInt32BE(20)) <= 2048, p.id); }
});
test('八種表情，名稱不重複', () => { assert.equal(rig.expressions.length, 8); assert.equal(new Set(rig.expressions.map((e) => e.nameZh)).size, 8); });
test('遮罩指到存在的圖層', () => { const ids = new Set(rig.parts.map((p) => p.id)); for (const p of rig.parts) for (const c of [p.clipBy ?? []].flat()) assert.ok(ids.has(c), `${p.id} → ${c}`); });
