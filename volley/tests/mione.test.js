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
  assert.deepEqual(ROSTER[0].map((p) => p.number), [7, 4, 12, 21, 5]);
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

/** 近看版某個材質的頂點（公分，靜止姿勢） */
function points(name) {
  const b = readFileSync(url('models/hero_mione.glb')), len = b.readUInt32LE(12), g = JSON.parse(b.toString('utf8', 20, 20 + len)), bin = 28 + len;
  const out = [];
  for (const m of g.meshes) for (const p of m.primitives) {
    if (g.materials[p.material].name !== name) continue;
    const a = g.accessors[p.attributes.POSITION], v = g.bufferViews[a.bufferView], step = v.byteStride ?? 12;
    for (let i = 0; i < a.count; i++) { const o = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * step; out.push([0, 4, 8].map((k) => b.readFloatLE(o + k) * 100)); }
  }
  return out;
}

test('五官比例：以立繪圖層量到的位置為準，側面也要對', () => {
  const face = points('Face');
  const front = (x, y, r = 0.45) => Math.max(...face.filter((p) => Math.hypot(p[0] - x, p[1] - y) < r).map((p) => p[2])); // 某個位置的臉有多前面
  const mid = face.filter((p) => Math.abs(p[0]) < 0.35 && p[2] > 5);
  const chin = Math.min(...mid.map((p) => p[1])), tip = mid.filter((p) => p[1] > 140 && p[1] < 144).reduce((a, b) => (b[2] > a[2] ? b : a));
  assert.ok(Math.abs(chin - 134.75) < 0.25, `下巴 ${chin.toFixed(2)}，立繪在 134.75`);
  assert.ok(tip[1] > 141.2 && tip[1] < 142.1, `鼻尖 ${tip[1].toFixed(2)}，立繪畫在 141.7`);
  // 側面看：眼睛只剩正面寬度的一半多，而且陷在鼻樑後面
  const inner = front(2.4, 145.2), outer = front(7.0, 145.2), seen = (inner - outer) / 4.6;
  assert.ok(seen > 0.4 && seen < 0.65, `側面眼寬是正面的 ${(seen * 100).toFixed(0)}%`);
  assert.ok(front(0, 146.3) - inner > 1, '眼睛要在鼻樑後面');
  // 鼻尖 > 嘴唇 > 下巴，一層一層往後
  const lip = front(0, 139.3, 0.3), jaw = front(0, 136, 0.4);
  assert.ok(tip[2] - lip > 0.9 && tip[2] - lip < 2, `唇在鼻尖後 ${(tip[2] - lip).toFixed(2)}`);
  assert.ok(lip - jaw > 0.6 && lip - jaw < 1.8, `下巴在唇後 ${(lip - jaw).toFixed(2)}`);
  const bangs = Math.max(...points('Hair').filter((p) => Math.abs(p[0]) < 6 && p[1] > 144 && p[1] < 151).map((p) => p[2]));
  assert.ok(bangs < tip[2] + 0.6, `瀏海凸出鼻尖 ${(bangs - tip[2]).toFixed(2)}`);
});

test('長髮照四視圖的輪廓：兩側捲髮張開、後髮及腰、遠近兩版一致', () => {
  const b = readFileSync(url('models/hero_mione.glb')), len = b.readUInt32LE(12), doc = JSON.parse(b.toString('utf8', 20, 20 + len));
  for (const name of ['Hair', 'HairFar']) {
    const mesh = doc.nodes.find((n) => n.name === name).mesh, acc = doc.accessors[doc.meshes[mesh].primitives[0].attributes.POSITION];
    const [x0, y0, z0] = acc.min.map((v) => v * 100), [x1, y1] = acc.max.map((v) => v * 100);
    assert.ok(x1 > 24 && x0 < -24 && x1 < 32 && x0 > -32, `${name} 左右 ${x0.toFixed(1)}～${x1.toFixed(1)}`);
    assert.ok(y0 > 90 && y0 < 102 && y1 > 162 && y1 < 165.5, `${name} 上下 ${y0.toFixed(1)}～${y1.toFixed(1)}`);
    assert.ok(z0 < -20 && z0 > -32, `${name} 後面 ${z0.toFixed(1)}`);
  }
});
