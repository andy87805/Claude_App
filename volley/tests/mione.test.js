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

test('她的頭：骨架與球員模型一致，頭髮有彈性骨，貼圖齊全', () => {
  assert.ok(existsSync(url('models/hero_mione.glb')), '缺少模型');
  const hero = glb('hero_mione.glb'), base = glb('player.glb');
  const joints = (g) => g.skins[0].joints.map((j) => g.nodes[j].name);
  assert.deepEqual(joints(hero), joints(base));
  for (const n of ['LooseB', 'LooseL', 'LooseR', 'LockL', 'LockR']) assert.ok(joints(base).some((j) => j.startsWith(`Tail${n}`)), n);
  const mats = hero.materials.map((m) => m.name);
  for (const n of ['Head', 'Hair', 'Pin']) assert.ok(mats.includes(n), n);
  const tris = hero.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + hero.accessors[p.indices].count / 3, 0);
  assert.ok(tris < 45000, `${tris} 面`);
  for (const f of ['mione_face.webp', 'mione_mask.webp']) assert.ok(existsSync(url(`textures/${f}`)), f);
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
