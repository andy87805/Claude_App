// 不需要瀏覽器就能驗證的呈現層：音效、動畫選擇、鏡頭、動態解析度、特寫條件
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOUNDS, gymImpulse, soundsFor } from '../src/audio/synth.js';
import { createResolutionGovernor } from '../src/render/governor.js';
import { TEAM_STYLE, ROSTER } from '../src/data/roster.js';
import { createMatch } from '../src/sim/match.js';

const SR = 22050;

test('每個音效都有聲音、不爆音、頭尾不喀聲', () => {
  for (const [name, make] of Object.entries(SOUNDS)) {
    const d = make(SR);
    let peak = 0, bad = 0;
    for (const v of d) { peak = Math.max(peak, Math.abs(v)); if (!Number.isFinite(v)) bad++; }
    assert.equal(bad, 0, `${name} 有無效樣本`);
    assert.ok(peak > 0.2 && peak <= 0.95, `${name} 峰值 ${peak}`);
    if (name !== 'ambience') assert.ok(Math.abs(d.at(-1)) < 0.01, `${name} 結尾 ${d.at(-1)}`);
  }
});

test('觀眾低語頭尾相接，循環時不會有斷點', () => {
  const d = SOUNDS.ambience(SR);
  assert.ok(Math.abs(d[0] - d.at(-1)) < 0.12, `${d[0]} / ${d.at(-1)}`);
});

test('殘響是立體聲且會衰減', () => {
  const [l, r] = gymImpulse(SR);
  const e = (b, a, z) => b.slice(a, z).reduce((s, v) => s + v * v, 0);
  assert.ok(e(l, 0, SR / 2) > e(l, SR, SR * 1.5) * 20);
  assert.notDeepEqual(l.slice(1000, 1010), r.slice(1000, 1010));
});

test('完美觸球才有完美音效，每種擊球都有對應的聲音', () => {
  const names = (e) => soundsFor(e).map((s) => s.name);
  assert.ok(names({ type: 'hit', kind: 'spike', quality: 0.85 }).includes('perfect'));
  assert.ok(!names({ type: 'hit', kind: 'spike', quality: 0.7 }).includes('perfect'));
  for (const kind of ['receive', 'set', 'spike', 'serve', 'block']) {
    for (const n of names({ type: 'hit', kind, quality: 0.5 })) assert.ok(SOUNDS[n], n);
  }
  for (const e of [{ type: 'point', reason: 'in' }, { type: 'net-touch' }, { type: 'serve-ready' }, { type: 'set-end' }, { type: 'knockdown' }]) {
    assert.ok(names(e).length > 0);
    for (const n of names(e)) assert.ok(SOUNDS[n], n);
  }
});

test('動態解析度：慢就降、不低於下限；穩定才升、不超過上限；長停頓不算', () => {
  const g = createResolutionGovernor({ max: 2, min: 0.75, window: 10 });
  let r = 2;
  const run = (dt, n) => { for (let i = 0; i < n; i++) r = g.update(dt) ?? r; };
  run(1 / 30, 10);
  assert.ok(r < 2);
  run(1 / 30, 500);
  assert.equal(r, 0.75);
  run(0.5, 50);
  assert.equal(r, 0.75);
  run(1 / 60, 2000);
  assert.equal(r, 2);
});

test('名單的背號與模擬一致，髮型與名字不重複', () => {
  const m = createMatch({ mode: '3v3', difficulty: 'normal', format: 'quick', humanTeam: null, seed: 1 });
  for (const p of m.players) assert.equal(p.number, ROSTER[p.team][Number(p.id.at(-1))].number, p.id);
  const all = ROSTER.flat();
  assert.equal(new Set(all.map((p) => p.hair)).size, all.length);
  assert.equal(new Set(all.map((p) => p.name)).size, all.length);
  assert.equal(TEAM_STYLE.length, 2);
});
