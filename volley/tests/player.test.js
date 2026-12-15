import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, stepPlayer, emptyCommand } from '../src/sim/player.js';
import { FIXED_DT, RUN_SPEED, SPRINT_SPEED, STAMINA_MAX } from '../src/sim/constants.js';

const make = (over = {}) => createPlayer({ id: 'p', team: 0, number: 7, isHuman: true, pos: { x: -5, y: 0, z: 0 }, ...over });
const cmd = (over = {}) => ({ ...emptyCommand(), ...over });
const run = (p, c, seconds) => { for (let t = 0; t < seconds; t += FIXED_DT) stepPlayer(p, c, FIXED_DT); };
const speed = (p) => Math.hypot(p.vel.x, p.vel.z);

test('跑步速度為 RUN_SPEED', () => {
  const p = make();
  run(p, cmd({ move: { x: 0, z: 1 } }), 1);
  assert.ok(Math.abs(speed(p) - RUN_SPEED) < 0.01, `速度 ${speed(p)}`);
});

test('衝刺比較快而且會消耗體力', () => {
  const p = make();
  run(p, cmd({ move: { x: 0, z: 1 }, sprint: true }), 1);
  assert.ok(Math.abs(speed(p) - SPRINT_SPEED) < 0.01, `速度 ${speed(p)}`);
  assert.ok(p.stamina < STAMINA_MAX - 15);
});

test('體力用完不能衝刺也不能魚躍，體力不會變負數', () => {
  const p = make();
  p.stamina = 0;
  run(p, cmd({ move: { x: 0, z: 1 }, sprint: true }), 0.5);
  assert.ok(speed(p) <= RUN_SPEED + 0.01, `速度 ${speed(p)}`);
  p.stamina = 0;
  stepPlayer(p, cmd({ move: { x: 0, z: 1 }, dive: true }), FIXED_DT);
  assert.notEqual(p.state, 'dive');
  assert.ok(p.stamina >= 0);
});

test('起跳後會落回地面', () => {
  const p = make();
  stepPlayer(p, cmd({ jump: true }), FIXED_DT);
  assert.equal(p.onGround, false);
  let maxY = 0;
  for (let i = 0; i < 120; i++) { stepPlayer(p, cmd(), FIXED_DT); maxY = Math.max(maxY, p.pos.y); }
  assert.equal(p.onGround, true);
  assert.equal(p.pos.y, 0);
  assert.ok(maxY > 0.8, `跳躍高度 ${maxY}`);
});

test('魚躍 → 倒地 → 恢復', () => {
  const p = make();
  stepPlayer(p, cmd({ move: { x: 1, z: 0 }, dive: true }), FIXED_DT);
  assert.equal(p.state, 'dive');
  run(p, cmd({ move: { x: 0, z: 1 } }), 0.5);
  assert.equal(p.state, 'down');
  run(p, cmd(), 1.0);
  assert.notEqual(p.state, 'down');
});

test('不能跑過網子', () => {
  const p = make({ pos: { x: -1, y: 0, z: 0 } });
  run(p, cmd({ move: { x: 1, z: 0 }, sprint: true }), 2);
  assert.ok(p.pos.x <= -0.2, `x=${p.pos.x}`);
  const q = make({ team: 1, pos: { x: 1, y: 0, z: 0 } });
  run(q, cmd({ move: { x: -1, z: 0 } }), 2);
  assert.ok(q.pos.x >= 0.2, `x=${q.pos.x}`);
});
