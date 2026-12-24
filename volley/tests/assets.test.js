// 模型與貼圖檔是否完整：程式會用到的動作、髮型、部位都要在
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { ROSTER, REFEREE } from '../src/data/roster.js';

const file = (p) => new URL(`../assets/${p}`, import.meta.url);
function gltf(p) {
  const b = readFileSync(file(p));
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
}

test('球員模型：動作、髮型、部位齊全', () => {
  const g = gltf('models/player.glb');
  const clips = g.animations.map((a) => a.name);
  for (const c of ['idle', 'run', 'sprint', 'back', 'left', 'right', 'cheer', 'sad', 'ready', 'receive_hold', 'receive', 'set_hold', 'set', 'air', 'spike_hold', 'spike', 'block',
    'serve_hold', 'serve_charge', 'serve', 'dive', 'knocked', 'stand', 'bench', 'ref_left', 'ref_right']) assert.ok(clips.includes(c), c);
  const names = g.meshes.map((m) => m.name);
  for (const p of [...ROSTER.flat(), REFEREE.info].filter((q) => q.hero !== 'dmon')) assert.ok(names.includes(`Hair_${p.hair}`), p.hair);
  const mats = g.meshes.find((m) => m.name === 'Body').primitives.map((p) => g.materials[p.material].name);
  for (const n of ['Face', 'Head', 'Arms', 'Legs', 'Jersey', 'Shorts', 'Shadow']) assert.ok(mats.includes(n), n);
});

test('體育館模型沒有無效座標，光照貼圖都在', () => {
  const g = gltf('models/arena.glb');
  assert.deepEqual(g.meshes.map((m) => m.name), ['Struct', 'Window', 'Lamp']);
  for (const a of g.accessors) for (const v of [...(a.min ?? []), ...(a.max ?? [])]) assert.ok(Number.isFinite(v));
  for (const t of ['wood', 'floor_light', 'arena_light']) assert.ok(statSync(file(`textures/${t}.jpg`)).size > 10000, t);
});
