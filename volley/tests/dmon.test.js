import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ROSTER } from '../src/data/roster.js';
import { createMatch } from '../src/sim/match.js';
import { MORPHS } from '../src/render/hero-logic.js';

const url = (p) => new URL(`../assets/${p}`, import.meta.url);
const glb = (p) => { const b = readFileSync(url(`models/${p}`)); return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))); };
const at = ROSTER[0].findIndex((p) => p.hero === 'dmon');

test('D.Mon 是朝霧的第五位球員，選她上場就是 5 號', () => {
  assert.equal(at, 4);
  for (const mode of ['1v1', '2v2', '3v3']) {
    const m = createMatch({ mode, difficulty: 'normal', format: 'quick', humanTeam: 0, character: at, seed: 1 });
    const mine = m.players.filter((p) => p.team === 0);
    assert.equal(mine[0].number, 5, mode);
    assert.equal(new Set(mine.map((p) => p.number)).size, mine.length);
  }
});

test('D.Mon 的模型只有穿著戰鬥服的部位，貼圖齊全', () => {
  const hero = glb('hero_dmon.glb');
  assert.deepEqual(hero.materials.map((m) => m.name).sort(), ['Brows', 'Eyes', 'Hair', 'HairFar', 'Head', 'Outfit', 'OutfitFar']);
  for (const n of ['body', 'mask', 'normal', 'hair', 'eye']) assert.ok(existsSync(url(`textures/dmon_${n}.webp`)), n);
});

test('D.Mon 的骨架和大家同名、同方向，骨盆一樣高，動作才能共用', () => {
  const joints = (g) => g.skins[0].joints.map((j) => g.nodes[j]);
  const a = joints(glb('hero_dmon.glb')), b = joints(glb('player.glb'));
  assert.deepEqual(a.map((n) => n.name), b.map((n) => n.name));
  a.forEach((n, i) => (n.rotation ?? [0, 0, 0, 1]).forEach((x, k) => assert.ok(Math.abs(x - (b[i].rotation ?? [0, 0, 0, 1])[k]) < 1e-4, n.name)));
  const hips = a.findIndex((n) => n.name === 'Hips');
  assert.ok(Math.abs(a[hips].translation[1] - b[hips].translation[1]) < 1e-4);
});

/** 套上遊戲的靜止骨架後，最低的頂點離地多高（模型檔裡存的是她原本張腿的站姿，不能直接量） */
function soleHeight() {
  const b = readFileSync(url('models/hero_dmon.glb')), len = b.readUInt32LE(12), g = JSON.parse(b.toString('utf8', 20, 20 + len)), bin = 28 + len;
  const read = (i, n) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], [size, get, div] = { 5126: [4, 'readFloatLE', 1], 5121: [1, 'readUInt8', 255], 5123: [2, 'readUInt16LE', 65535] }[a.componentType];
    const at0 = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? size * n;
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => b[get](at0 + k * step + c * size) / (a.normalized ? div : 1)));
  };
  const mul = (A, B) => A.map((_, i) => { const r = i % 4, c = i - r; return [0, 1, 2, 3].reduce((s, k) => s + A[r + k * 4] * B[c + k], 0); }); // 直排矩陣
  const parent = new Map(g.nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i])));
  const world = (i) => {
    const n = g.nodes[i], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], t = n.translation ?? [0, 0, 0];
    const m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, ...t, 1];
    return parent.has(i) ? mul(world(parent.get(i)), m) : m;
  };
  const skin = g.skins[0], inv = read(skin.inverseBindMatrices, 16), M = skin.joints.map((j, i) => mul(world(j), inv[i]));
  const at = g.meshes.find((m) => m.name === 'Outfit').primitives[0].attributes;
  const P = read(at.POSITION, 3), J = read(at.JOINTS_0, 4), W = read(at.WEIGHTS_0, 4);
  return Math.min(...P.map((p, i) => J[i].reduce((s, j, k) => s + W[i][k] * (M[j][1] * p[0] + M[j][5] * p[1] + M[j][9] * p[2] + M[j][13]), 0)));
}

test('D.Mon 腳踩在地上，臉和眉毛有四種表情', () => {
  const g = glb('hero_dmon.glb'), prim = (name) => g.meshes.find((m) => m.name === name).primitives[0];
  const low = soleHeight();
  assert.ok(Math.abs(low) < 0.012, `鞋底 ${low}`);
  for (const n of ['Head', 'Brows']) assert.equal(prim(n).targets.length, MORPHS.length, n);
});

test('D.Mon 的面數：近看不超過 7 萬，遠看不超過 1 萬 5', () => {
  const g = glb('hero_dmon.glb'), tris = { near: 0, far: 0 };
  for (const p of g.meshes.flatMap((m) => m.primitives)) tris[g.materials[p.material].name.endsWith('Far') ? 'far' : 'near'] += g.accessors[p.indices].count / 3;
  assert.ok(tris.near > 30000 && tris.near < 70000, `近 ${tris.near}`);
  assert.ok(tris.far > 5000 && tris.far < 15000, `遠 ${tris.far}`);
});
