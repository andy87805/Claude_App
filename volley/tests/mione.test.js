import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ROSTER } from '../src/data/roster.js';
import { createMatch } from '../src/sim/match.js';
import { MORPHS } from '../src/render/hero-logic.js';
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
  assert.deepEqual([...mats].sort(), ['Eyes', 'Hair', 'HairFar', 'Head', 'Outfit', 'OutfitFar']);
  for (const n of ['body', 'mask', 'normal', 'hair', 'eye']) assert.ok(existsSync(url(`textures/mione_${n}.webp`)), n);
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
function points(name, attribute = 'POSITION', n = 3, unit = 100) {
  const b = readFileSync(url('models/hero_mione.glb')), len = b.readUInt32LE(12), g = JSON.parse(b.toString('utf8', 20, 20 + len)), bin = 28 + len;
  const out = [];
  for (const m of g.meshes) for (const p of m.primitives) {
    if (g.materials[p.material].name !== name) continue;
    const a = g.accessors[p.attributes[attribute]], v = g.bufferViews[a.bufferView], step = v.byteStride ?? 4 * n;
    for (let i = 0; i < a.count; i++) { const o = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * step; out.push(Array.from({ length: n }, (_, k) => b.readFloatLE(o + 4 * k) * unit)); }
  }
  return out;
}

test('五官比例：下巴、鼻尖、眼睛在立繪的位置，虹膜是直的橢圓', () => {
  const face = points('Head');
  const front = (x, y, r = 0.45) => Math.max(...face.filter((p) => Math.hypot(p[0] - x, p[1] - y) < r).map((p) => p[2])); // 某個位置的臉有多前面
  const mid = face.filter((p) => Math.abs(p[0]) < 0.4 && p[2] > 5);
  const chin = Math.min(...mid.map((p) => p[1])), tip = mid.filter((p) => p[1] > 139 && p[1] < 144).reduce((a, b) => (b[2] > a[2] ? b : a));
  assert.ok(Math.abs(chin - 134.75) < 0.6, `下巴 ${chin.toFixed(2)}，立繪在 134.75`);
  assert.ok(tip[1] > 141.2 && tip[1] < 142.1, `鼻尖 ${tip[1].toFixed(2)}，立繪畫在 141.7`);
  // 虹膜畫在貼圖正中央、半徑 0.325 的圓裡：從貼圖座標換算它在臉上的位置和大小
  const place = points('Eyes'), uv = points('Eyes', 'TEXCOORD_0', 2, 1);
  for (const side of [1, -1]) {
    const seen = place.map((p, i) => [...p, ...uv[i]]).filter((p) => p[0] * side > 0 && Math.hypot(p[3] - 0.5, p[4] - 0.5) < 0.4);
    const line = (k, t) => { // 位置 = 中心 + 斜率 ×（貼圖座標 − 0.5）
      const n = seen.length, mt = seen.reduce((s, p) => s + p[t], 0) / n, mv = seen.reduce((s, p) => s + p[k], 0) / n;
      const slope = seen.reduce((s, p) => s + (p[t] - mt) * (p[k] - mv), 0) / seen.reduce((s, p) => s + (p[t] - mt) ** 2, 0);
      return [mv + slope * (0.5 - mt), Math.abs(slope) * 0.65];
    };
    const [x, w] = line(0, 3), [y, h] = line(1, 4);
    assert.ok(Math.abs(y - 145.1) < 0.3, `虹膜高度 ${y.toFixed(2)}`);
    assert.ok(Math.abs(x * side - 4.2) < 0.2, `虹膜離中線 ${x.toFixed(2)}`);
    assert.ok(Math.abs(h / w - 1.2) < 0.06, `虹膜高寬比 ${(h / w).toFixed(2)}，立繪是 1.2`);
    assert.ok(h > 2.8 && h < 3.5, `虹膜高 ${h.toFixed(2)} 公分`);
  }
  // 鼻尖 > 嘴唇 > 下巴，一層一層往後
  const lip = front(0, 139.3), jaw = front(0, 136);
  assert.ok(tip[2] - lip > 0.6 && tip[2] - lip < 2, `唇在鼻尖後 ${(tip[2] - lip).toFixed(2)}`);
  assert.ok(lip - jaw > 0.6 && lip - jaw < 1.9, `下巴在唇後 ${(lip - jaw).toFixed(2)}`);
});

test('臉有四種表情，閉眼時眼皮真的會蓋下來', () => {
  const g = glb('hero_mione.glb'), prim = g.meshes.find((m) => m.name === 'Head').primitives[0];
  assert.equal(prim.targets.length, MORPHS.length);
  prim.targets.forEach((t, i) => {
    const a = g.accessors[t.POSITION], most = Math.max(...a.min.map(Math.abs), ...a.max.map(Math.abs)) * 100;
    assert.ok(most > 0.15 && most < 4, `${MORPHS[i]} 最大位移 ${most.toFixed(2)} 公分`);
  });
  assert.ok(g.accessors[prim.targets[MORPHS.indexOf('blink')].POSITION].min[1] * 100 < -1.5);
});

test('腿要修長：小腿不能太粗，靴筒不能太高', () => {
  const leg = points('Outfit').filter((p) => p[0] > 0 && p[1] < 60);
  const size = (y, k) => { const v = leg.filter((p) => Math.abs(p[1] - y) < 1.2).map((p) => p[k]); return Math.max(...v) - Math.min(...v); };
  for (const y of [22, 30, 36]) assert.ok(size(y, 0) < 7.6 && size(y, 2) < 8.8, `高 ${y} 的小腿 ${size(y, 0).toFixed(1)}×${size(y, 2).toFixed(1)}`);
  const all = points('Outfit');
  assert.ok(Math.abs(Math.min(...all.map((p) => p[1]))) < 0.5, '鞋底要踩在地上');
});

test('手指要長在手指的骨頭上，否則手會從袖口脫開', () => {
  const b = readFileSync(url('models/hero_mione.glb')), g = glb('hero_mione.glb'), start = 28 + b.readUInt32LE(12);
  const read = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = { VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const size = { 5121: 1, 5123: 2, 5126: 4 }[a.componentType], get = { 5121: 'readUInt8', 5123: 'readUInt16LE', 5126: 'readFloatLE' }[a.componentType];
    const from = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? size * n;
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => b[get](from + k * step + c * size)));
  };
  const at = g.meshes.find((m) => m.name === 'Outfit').primitives[0].attributes, skin = g.skins[0];
  const pos = read(at.POSITION), joint = read(at.JOINTS_0), weight = read(at.WEIGHTS_0), inverse = read(skin.inverseBindMatrices);
  for (const side of ['Left', 'Right']) for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
    const bone = skin.joints.findIndex((q) => g.nodes[q].name === `${side}Hand${f}2`), m = inverse[bone];
    // 換到骨頭自己的座標，離原點就是離關節多遠
    const far = pos.filter((_, k) => joint[k].some((q, c) => q === bone && weight[k][c] > 0.6 * weight[k].reduce((x, y) => x + y)))
      .map(([x, y, z]) => Math.hypot(...[0, 1, 2].map((r) => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12])) * 100);
    assert.ok(far.length > 10, `${side}${f} 沒有網格`);
    const mean = far.reduce((x, y) => x + y) / far.length;
    assert.ok(mean < 3, `${side}${f} 離骨頭 ${mean.toFixed(1)} 公分`);
  }
});

test('長髮照四視圖的輪廓：兩側捲髮張開、後髮及腰、遠近兩版一致', () => {
  const b = readFileSync(url('models/hero_mione.glb')), len = b.readUInt32LE(12), doc = JSON.parse(b.toString('utf8', 20, 20 + len));
  for (const name of ['Hair', 'HairFar']) {
    const mesh = doc.nodes.find((n) => n.name === name).mesh, acc = doc.accessors[doc.meshes[mesh].primitives[0].attributes.POSITION];
    const [x0, y0, z0] = acc.min.map((v) => v * 100), [x1, y1] = acc.max.map((v) => v * 100);
    assert.ok(x1 > 24 && x0 < -24 && x1 < 32 && x0 > -32, `${name} 左右 ${x0.toFixed(1)}～${x1.toFixed(1)}`);
    assert.ok(y0 > 90 && y0 < 102 && y1 > 160 && y1 < 165.5, `${name} 上下 ${y0.toFixed(1)}～${y1.toFixed(1)}`);
    assert.ok(z0 < -20 && z0 > -32, `${name} 後面 ${z0.toFixed(1)}`);
  }
});
