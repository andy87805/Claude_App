// 不需要瀏覽器就能驗證的呈現層：音效、動畫選擇、鏡頭、動態解析度、特寫條件
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOUNDS, gymImpulse, soundsFor } from '../src/audio/synth.js';
import { createResolutionGovernor } from '../src/render/governor.js';
import { TEAM_STYLE, ROSTER } from '../src/data/roster.js';
import { createMatch } from '../src/sim/match.js';
import { matchShot, CAMERA_MODES } from '../src/render/shots.js';
import { aimZone } from '../src/render/aim-zone.js';
import { DICT } from '../src/ui/text.js';
import { gauges, hintRows } from '../src/ui/gauges.js';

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

test('重扣才有清脆的音效，每種擊球都有對應的聲音', () => {
  const names = (e) => soundsFor(e).map((s) => s.name);
  assert.ok(names({ type: 'hit', kind: 'spike', quality: 0.85, power: 0.9 }).includes('perfect'));
  assert.ok(!names({ type: 'hit', kind: 'spike', quality: 0.85, power: 0.4 }).includes('perfect'));
  for (const kind of ['receive', 'set', 'spike', 'serve', 'block']) {
    for (const n of names({ type: 'hit', kind, quality: 0.5 })) assert.ok(SOUNDS[n], n);
  }
  for (const e of [{ type: 'point', reason: 'in' }, { type: 'net-touch' }, { type: 'serve-ready' }, { type: 'set-end' }, { type: 'knockdown' }, { type: 'toss' }, { type: 'concussed' }]) {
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

// 世界座標 → 畫面座標（-1~1，y 朝上），用來驗證鏡頭看得到什麼
function project(shot, p, aspect = 16 / 9) {
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const f = sub(shot.look, shot.pos), l = Math.hypot(f.x, f.y, f.z); f.x /= l; f.y /= l; f.z /= l;
  const rl = Math.hypot(f.x, f.z), r = { x: -f.z / rl, y: 0, z: f.x / rl };
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const d = sub(p, shot.pos), depth = dot(d, f), k = 1 / Math.tan((shot.fov / 2) * Math.PI / 180) / depth;
  return { x: dot(d, r) * k / aspect, y: dot(d, u) * k, depth };
}
const seen = (q) => q.depth > 0 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1;

test('鏡頭：四種視角、兩隊都看得到自己、球和對面底線；兩隊畫面互為鏡像', () => {
  for (const mode of CAMERA_MODES) for (const team of [0, 1]) {
    const s = team === 0 ? -1 : 1;
    const shot = matchShot(mode, { target: { x: s * 5, y: 0, z: 0 }, team, ball: { x: s * 2, y: 3, z: 0 } });
    assert.ok(seen(project(shot, { x: s * 5, y: 0.7, z: 0 })), `${mode} 隊伍 ${team} 看不到自己`);
    assert.ok(seen(project(shot, { x: s * 2, y: 2.5, z: 0 })), `${mode} 隊伍 ${team} 看不到球`);
    if (mode !== 'broadcast') assert.ok(seen(project(shot, { x: -s * 9, y: 0, z: 0 })), `${mode} 隊伍 ${team} 看不到對面底線`);
  }
});

test('動態鏡頭：在正後方跟著左右移動，發球時升高，跳起來跟著升高，轉頭有上限', () => {
  const at = (o) => matchShot('dynamic', { target: { x: -5, y: 0, z: 0 }, team: 0, ball: { x: 0, y: 2, z: 0 }, ...o });
  assert.equal(at({ target: { x: -5, y: 0, z: 2 } }).pos.z, 2);
  assert.ok(at({ serving: true }).pos.y > at({}).pos.y + 1.5);
  assert.ok(Math.abs(at({ target: { x: -5, y: 1, z: 0 } }).pos.y - at({}).pos.y - 1.5) < 1e-9);
  const far = at({ ball: { x: -4, y: 2, z: 40 } });
  assert.ok(Math.atan2(far.look.z - far.pos.z, far.look.x - far.pos.x) < 0.13);
  assert.ok(at({ zoom: 1.4 }).pos.x < at({}).pos.x);
});

test('準星顏色看瞄到哪裡：對方場內、自己場內、界外', () => {
  assert.equal(aimZone({ x: 5, z: 0 }, 0), 'opponent');
  assert.equal(aimZone({ x: 5, z: 0 }, 1), 'own');
  assert.equal(aimZone({ x: 9.5, z: 0 }, 0), 'out');
});

test('量表與按鍵提示跟著狀態走', () => {
  const m = createMatch({ mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: 0, seed: 1 });
  const me = m.players[0], row = (k) => hintRows(m, me).find((r) => r[0] === k), usable = (k) => row(k)?.[2] ?? null;
  assert.deepEqual(gauges(m, me), { jump: null, hit: null });
  m.phase = 'serving'; me.serveCharge = 0.5;
  assert.deepEqual(gauges(m, me).hit, { level: 0.5, kind: 'toss' });
  assert.equal(usable('kToss'), true); assert.equal(usable('kReset'), true); assert.equal(usable('kTouch'), null);
  m.phase = 'toss';
  assert.equal(usable('kToss'), null); assert.equal(usable('kTouch'), true); assert.equal(usable('kSet'), false);
  m.phase = 'rally'; me.serveCharge = 0; me.setting = true; me.setCharge = 0.3;
  assert.equal(gauges(m, me).hit.kind, 'set');
  assert.equal(usable('kSet'), true); assert.equal(usable('kDive'), true);
  me.forwardHold = 1;
  assert.equal(gauges(m, me).hit.kind, 'dump');
  me.setting = false; me.onGround = false; me.charging = true; me.hitCharge = 0.7;
  assert.deepEqual(gauges(m, me).hit, { level: 0.7, kind: 'spike' });
  assert.equal(usable('kSpike'), true); assert.equal(usable('kBlock'), true); assert.equal(usable('kJump'), false); assert.equal(usable('kDive'), null);
  me.jumpHold = 1.0; me.stamina = 100;
  assert.equal(gauges(m, me).jump.level, 1); assert.equal(gauges(m, me).jump.bam, false);
  me.jumpHold = 1.5;
  assert.equal(gauges(m, me).jump.bam, true); assert.equal(gauges(m, me).jump.over, false);
  me.jumpHold = 3;
  assert.equal(gauges(m, me).jump.over, true);
  me.jumpHold = 1.5; me.stamina = 10;
  assert.equal(gauges(m, me).jump.bam, false);
  m.phase = 'point-pause';
  assert.equal(usable('kSpike'), false); assert.equal(usable('kPause'), true);
  for (const [k] of hintRows(m, me)) assert.ok(DICT.en[k], k);
});
