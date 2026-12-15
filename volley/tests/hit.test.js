import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveArc, solveDrive, classifyContact, resolveHit } from '../src/sim/hit.js';
import { GRAVITY, BALL_RADIUS } from '../src/sim/constants.js';
import { createRng } from '../src/sim/rng.js';

// 不含空氣阻力的積分，回傳落點與最高點
function fly(from, vel) {
  const p = { ...from }; const v = { ...vel }; const dt = 1 / 600;
  let apex = p.y;
  for (let i = 0; i < 60000; i++) {
    v.y -= GRAVITY * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    apex = Math.max(apex, p.y);
    if (p.y <= BALL_RADIUS && v.y < 0) return { x: p.x, z: p.z, apex };
  }
  return null;
}

const player = (over = {}) => ({ pos: { x: -2, y: 0, z: 0 }, onGround: true, ...over });
const ballAt = (x, y, z) => ({ pos: { x, y, z }, vel: { x: 0, y: -1, z: 0 } });

test('solveArc 打到目標且最高點正確', () => {
  const from = { x: -6, y: 1, z: 0 };
  const to = { x: -1, y: BALL_RADIUS, z: 1 };
  const r = fly(from, solveArc(from, to, 4.5));
  assert.ok(Math.hypot(r.x - to.x, r.z - to.z) < 0.05, JSON.stringify(r));
  assert.ok(Math.abs(r.apex - 4.5) < 0.05, `最高點 ${r.apex}`);
});

test('solveDrive 打到目標', () => {
  const from = { x: -0.5, y: 3.0, z: 0 };
  const to = { x: 6, y: BALL_RADIUS, z: 2 };
  const r = fly(from, solveDrive(from, to, 20));
  assert.ok(Math.hypot(r.x - to.x, r.z - to.z) < 0.05, JSON.stringify(r));
});

test('依球高與是否在空中判斷觸球種類', () => {
  assert.equal(classifyContact(player(), ballAt(-2, 1.0, 0.3), false), 'receive');
  assert.equal(classifyContact(player(), ballAt(-2, 2.0, 0.3), false), 'set');
  assert.equal(classifyContact(player({ pos: { x: -2, y: 0.8, z: 0 }, onGround: false }), ballAt(-2, 3.2, 0.3), false), 'spike');
  assert.equal(classifyContact(player({ pos: { x: -0.4, y: 0.6, z: 0 }, onGround: false }), ballAt(-0.2, 2.7, 0), true), 'block');
  assert.equal(classifyContact(player(), ballAt(-2, 1.0, 1.5), false), null);
});

test('完美觸球沒有誤差', () => {
  const p = player({ pos: { x: -5, y: 0, z: 0 } });
  const b = ballAt(-5, 0.9, 0);
  const aim = { x: -1, z: 0.5 };
  for (const kind of ['receive', 'set', 'spike', 'serve']) {
    const vel = resolveHit(p, b, kind, aim, 1, createRng(1));
    const r = fly(b.pos, vel);
    assert.ok(Math.hypot(r.x - aim.x, r.z - aim.z) < 0.05, `${kind} 落點 ${JSON.stringify(r)}`);
  }
});

// 球通過 x = 0 時的高度（不計空氣阻力）
function heightAtNet(from, vel) {
  const t = -from.x / vel.x;
  return from.y + vel.y * t - 0.5 * GRAVITY * t * t;
}

test('底線發球與後排扣球都會越過網子', () => {
  const server = player({ pos: { x: -9.6, y: 0, z: 0 } });
  const b = ballAt(-9.9, 2.4, 0);
  for (const q of [0.3, 0.7, 1]) {
    const vel = resolveHit(server, b, 'serve', { x: 6, z: 0 }, q, createRng(3));
    assert.ok(heightAtNet(b.pos, vel) > 2.24 + 0.15, `發球 q=${q} 過網高度 ${heightAtNet(b.pos, vel)}`);
  }
  const hitter = player({ pos: { x: -4, y: 0.8, z: 0 }, onGround: false });
  const hb = ballAt(-4, 3.0, 0);
  const vel = resolveHit(hitter, hb, 'spike', { x: 3, z: 1 }, 1, createRng(3));
  assert.ok(heightAtNet(hb.pos, vel) > 2.24 + 0.15, `扣球過網高度 ${heightAtNet(hb.pos, vel)}`);
});
