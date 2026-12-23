import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ROSTER } from '../src/data/roster.js';
import { createMatch } from '../src/sim/match.js';
import { loadChoice, validCharacter } from '../src/ui/choice.js';

const url = (p) => new URL(`../assets/${p}`, import.meta.url);
const glb = (p) => { const b = readFileSync(url(`models/${p}`)); return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))); };
const at = ROSTER[0].findIndex((p) => p.hero === 'mione');

test('汐暮 澪音是朝霧的第四位球員，原本三位都還在', () => {
  assert.deepEqual(ROSTER[0].map((p) => p.number), [7, 4, 12, 21]);
  assert.equal(ROSTER[0][at]?.name, '汐暮 澪音');
});

test('選她上場，場上就是 21 號', () => {
  for (const mode of ['1v1', '2v2', '3v3']) {
    const m = createMatch({ mode, difficulty: 'normal', format: 'quick', humanTeam: 0, character: 3, seed: 1 });
    assert.equal(m.players.find((p) => p.team === 0).number, 21, mode);
    assert.equal(new Set(m.players.filter((p) => p.team === 0).map((p) => p.number)).size, m.players.length / 2);
  }
});

test('她穿自己的衣服：遠近兩種模型都是同一套，沒有球衣', () => {
  assert.ok(existsSync(url('models/hero_mione.glb')), '缺少模型');
  const hero = glb('hero_mione.glb'), mats = hero.materials.map((m) => m.name);
  for (const n of ['Face', 'Outfit', 'Hair', 'Arms', 'FaceFar', 'OutfitFar', 'HairFar', 'ArmsFar']) assert.ok(mats.includes(n), n);
  for (const n of ['Jersey', 'Shorts', 'Kneepad', 'Shoe']) assert.ok(!mats.includes(n), n);
  for (const f of ['mione_face.webp', 'mione_mask.webp', 'mione_body.webp', 'mione_hair.webp']) assert.ok(existsSync(url(`textures/${f}`)), f);
});

test('她的骨架和大家同名、同方向，動作才能共用；身材可以不同', () => {
  const hero = glb('hero_mione.glb'), base = glb('player.glb');
  const joints = (g) => g.skins[0].joints.map((j) => g.nodes[j]);
  const a = joints(hero), b = joints(base);
  assert.deepEqual(a.map((n) => n.name), b.map((n) => n.name));
  a.forEach((n, i) => n.rotation.forEach((x, k) => assert.ok(Math.abs(x - (b[i].rotation ?? [0, 0, 0, 1])[k]) < 1e-4, n.name)));
  const hips = a.findIndex((n) => n.name === 'Hips');
  assert.ok(Math.abs(a[hips].translation[1] - b[hips].translation[1]) < 1e-4); // 動作裡的骨盆高度是絕對值
  for (const n of ['LooseB', 'LooseL', 'LooseR', 'LockL', 'LockR']) assert.ok(a.some((j) => j.name.startsWith(`Tail${n}`)), n);
});

test('面數：近看不超過 7 萬，遠看不超過 1 萬 5', () => {
  const hero = glb('hero_mione.glb'), tris = { near: 0, far: 0 };
  for (const p of hero.meshes.flatMap((m) => m.primitives)) tris[hero.materials[p.material].name.endsWith('Far') ? 'far' : 'near'] += hero.accessors[p.indices].count / 3;
  assert.ok(tris.near > 40000 && tris.near < 70000, `近 ${tris.near}`);
  assert.ok(tris.far > 5000 && tris.far < 15000, `遠 ${tris.far}`);
});

test('選角存檔：會記得她；換到只有三個人的隊伍時不會選到不存在的人', () => {
  const stored = (v) => { globalThis.localStorage = { getItem: () => JSON.stringify(v) }; try { return loadChoice(); } finally { delete globalThis.localStorage; } };
  assert.equal(stored({ humanTeam: 0, character: 3 }).character, 3);
  assert.equal(stored({ humanTeam: 1, character: 3 }).character, 0);
});

test('選了第四位再換到三人的隊伍，會改選第一位', () => {
  assert.equal(validCharacter(1, 3), 0);
  assert.equal(validCharacter(0, 3), 3);
  assert.equal(validCharacter(1, 2), 2);
});
