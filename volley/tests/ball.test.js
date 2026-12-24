import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBall, stepBall, predictLanding, isIn } from '../src/sim/ball.js';
import { FIXED_DT, GRAVITY, BALL_RADIUS, NET_HEIGHT, CURVE, FLOAT_WOBBLE } from '../src/sim/constants.js';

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
  const want = Math.sqrt(2 * (3 - BALL_RADIUS) / GRAVITY);
  assert.ok(Math.abs(landed.t - want) < 0.03, `落地時間 ${landed.t}，應為 ${want}`);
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
  const ball = createBall({ x: -0.3, y: 1.1, z: 0 });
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

test('沒有空氣阻力：水平速度全程不變', () => {
  const ball = createBall({ x: -8, y: 2, z: 0 });
  ball.vel = { x: 9, y: 5, z: 1 };
  for (let i = 0; i < 60; i++) stepBall(ball, FIXED_DT);
  assert.equal(ball.vel.x, 9);
  assert.ok(Math.abs(ball.pos.x - 1) < 1e-9 && Math.abs(ball.pos.y - (2 + 5 - GRAVITY / 2)) < 1e-9, JSON.stringify(ball.pos));
});

test('彎球往旋轉的方向偏，飄球左右晃但不會越飄越遠', () => {
  const at = (over) => {
    const ball = Object.assign(createBall({ x: -9, y: 3, z: 0 }), { vel: { x: 8, y: 3, z: 0 } }, over);
    let max = 0;
    for (let i = 0; i < 60; i++) { stepBall(ball, FIXED_DT); max = Math.max(max, Math.abs(ball.pos.z)); }
    return { z: ball.pos.z, max };
  };
  assert.ok(Math.abs(at({ spin: { x: 0, z: CURVE } }).z - CURVE / 2) < 0.2);
  assert.ok(at({ spin: { x: 0, z: -CURVE } }).z < 0);
  const f = at({ wobble: { x: 0, z: 1, phase: 1, t: 0 } });
  assert.ok(f.max > 0.1 && f.max <= FLOAT_WOBBLE * 2 + 1e-9, `晃動 ${f.max}`);
});

test('擦到網帶上緣會滾過去，從網子下面鑽過去會回報 under', () => {
  const roll = createBall({ x: -0.05, y: NET_HEIGHT + 0.08, z: 0 });
  roll.vel = { x: 6, y: 0, z: 0 };
  const r = stepBall(roll, FIXED_DT);
  assert.equal(r.hitNet, true);
  assert.equal(r.crossedNet.toTeam, 1);
  assert.ok(roll.vel.x > 0 && roll.vel.y > 0);
  const low = createBall({ x: -0.05, y: 0.4, z: 0 });
  low.vel = { x: 6, y: 0, z: 0 };
  assert.equal(stepBall(low, FIXED_DT).under, true);
});
