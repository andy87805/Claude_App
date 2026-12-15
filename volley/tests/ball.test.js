import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBall, stepBall, predictLanding, isIn } from '../src/sim/ball.js';
import { FIXED_DT } from '../src/sim/constants.js';

function runUntilLanded(ball, maxT = 10) {
  for (let t = 0; t < maxT; t += FIXED_DT) {
    const r = stepBall(ball, FIXED_DT);
    if (r.landed) return { ...r.landed, t: t + FIXED_DT };
  }
  return null;
}

test('自由落體約 sqrt(2h/g) 秒落地', () => {
  const ball = createBall({ x: -5, y: 3, z: 0 });
  const landed = runUntilLanded(ball);
  assert.ok(landed);
  assert.ok(Math.abs(landed.t - 0.78) < 0.03, `落地時間 ${landed.t}`);
});

test('predictLanding 與逐步模擬的落點一致', () => {
  const ball = createBall({ x: -6, y: 1, z: 0 });
  ball.vel = { x: 5, y: 7, z: 1.2 };
  const p = predictLanding(ball);
  assert.deepEqual(ball.pos, { x: -6, y: 1, z: 0 }, 'predictLanding 不可修改球');
  const real = runUntilLanded(ball);
  assert.ok(Math.abs(p.x - real.x) < 0.01 && Math.abs(p.z - real.z) < 0.01, `${JSON.stringify(p)} vs ${JSON.stringify(real)}`);
});

test('時速 30 m/s 的球不會穿過網子', () => {
  const ball = createBall({ x: -0.3, y: 1.5, z: 0 });
  ball.vel = { x: 30, y: 0, z: 0 };
  const r = stepBall(ball, FIXED_DT);
  assert.equal(r.hitNet, true);
  assert.ok(ball.pos.x < 0, `球跑到 x=${ball.pos.x}`);
  assert.ok(ball.vel.x < 0, '撞網後要往回彈');
});

test('從網子上方過去會回報過網', () => {
  const ball = createBall({ x: -0.3, y: 3.0, z: 0 });
  ball.vel = { x: 10, y: 0, z: 0 };
  let crossed = null;
  for (let i = 0; i < 10 && !crossed; i++) {
    const r = stepBall(ball, FIXED_DT);
    assert.equal(r.hitNet, false);
    crossed = r.crossedNet;
  }
  assert.equal(crossed.toTeam, 1);
});

test('壓線算界內', () => {
  assert.equal(isIn(9.05, 0), true);
  assert.equal(isIn(9.2, 0), false);
  assert.equal(isIn(0, -4.55), true);
  assert.equal(isIn(0, 4.7), false);
});
