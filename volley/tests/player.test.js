import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, stepPlayer, emptyCommand, jumpGauge } from '../src/sim/player.js';
import { FIXED_DT, RUN_SPEED, SPRINT_SPEED, SPRINT_COST, STAMINA_MAX, JUMP_CHARGE_TIME, JUMP_HEIGHT, BAM_HEIGHT, BAM_WINDOW, DOWN_TIME, GROGGY_TIME } from '../src/sim/constants.js';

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
  assert.ok(p.stamina < STAMINA_MAX - SPRINT_COST * 0.9);
});

test('體力用完不能衝刺；硬要魚躍會撲出去，但累倒比較久', () => {
  const p = make();
  p.stamina = 0;
  run(p, cmd({ move: { x: 0, z: 1 }, sprint: true }), 0.5);
  assert.ok(speed(p) <= RUN_SPEED + 0.01, `速度 ${speed(p)}`);
  p.stamina = 0;
  stepPlayer(p, cmd({ move: { x: 0, z: 1 }, dive: true }), FIXED_DT);
  assert.equal(p.state, 'dive');
  assert.ok(p.stamina >= 0);
  assert.equal(p.downTime, GROGGY_TIME);
  const q = make();
  stepPlayer(q, cmd({ dive: true }), FIXED_DT);
  assert.equal(q.stamina, STAMINA_MAX / 2, '魚躍用掉一半體力');
  assert.equal(q.downTime, DOWN_TIME);
});

test('起跳後會落回地面', () => {
  const p = make();
  stepPlayer(p, cmd({ jump: true }), FIXED_DT);
  assert.equal(p.onGround, true, '按住時還在蓄力');
  stepPlayer(p, cmd(), FIXED_DT);
  assert.equal(p.onGround, false);
  let maxY = 0;
  for (let i = 0; i < 120; i++) { stepPlayer(p, cmd(), FIXED_DT); maxY = Math.max(maxY, p.pos.y); }
  assert.equal(p.onGround, true);
  assert.equal(p.pos.y, 0);
  assert.ok(maxY > 0.75, `跳躍高度 ${maxY}`);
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

// 按住 hold 秒後放開，回傳最高點
function jumpAfter(hold, over = {}) {
  const p = Object.assign(make(), over);
  for (let i = 0; i < Math.round(hold / FIXED_DT); i++) stepPlayer(p, cmd({ jump: true }), FIXED_DT);
  let top = 0;
  for (let i = 0; i < 90; i++) { stepPlayer(p, cmd(), FIXED_DT); top = Math.max(top, p.pos.y); }
  return { top, p };
}

test('跳躍：蓄越久越高，蓄滿的瞬間放開是 BAM，體力不夠就只有普通高度', () => {
  const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.12, `${msg}：${a.toFixed(2)}，應為 ${b}`);
  near(jumpAfter(0.02).top, JUMP_HEIGHT[0], '點一下');
  near(jumpAfter(JUMP_CHARGE_TIME * 0.95).top, JUMP_HEIGHT[1], '快蓄滿');
  const bam = jumpAfter(JUMP_CHARGE_TIME + BAM_WINDOW / 2);
  near(bam.top, BAM_HEIGHT, 'BAM');
  near(jumpAfter(JUMP_CHARGE_TIME + BAM_WINDOW / 2, { stamina: 30 }).top, JUMP_HEIGHT[1], '體力不足');
  assert.ok(jumpAfter(1.5).top < JUMP_HEIGHT[1], '放太晚會退');
  assert.equal(jumpGauge(JUMP_CHARGE_TIME / 2).bam, false);
});

test('蓄力中按側身鍵會取消跳躍', () => {
  const p = make();
  for (let i = 0; i < 12; i++) stepPlayer(p, cmd({ jump: true }), FIXED_DT);
  for (let i = 0; i < 5; i++) stepPlayer(p, cmd({ jump: true, strafe: true }), FIXED_DT);
  for (let i = 0; i < 5; i++) stepPlayer(p, cmd(), FIXED_DT);
  assert.equal(p.onGround, true);
});

test('按住 Shift 側移時面向準星，不按就面向移動方向', () => {
  const p = make();
  run(p, cmd({ move: { x: 0, z: 1 }, aim: { x: 5, z: 0 }, strafe: true }), 0.2);
  assert.ok(Math.abs(p.facing) < 0.3, `面向 ${p.facing}`);
  run(p, cmd({ move: { x: 0, z: 1 }, aim: { x: 5, z: 0 } }), 0.2);
  assert.ok(Math.abs(p.facing - Math.PI / 2) < 0.01);
});

test('衝刺起跳撞上網子會撞暈，走到網前原地跳不會', () => {
  const hit = (vx) => {
    const p = make({ pos: { x: -0.8, y: 0, z: 0 } });
    p.vel.x = vx;
    stepPlayer(p, cmd({ move: { x: 1, z: 0 }, jump: true, sprint: vx > 4 }), FIXED_DT);
    let c = false;
    for (let i = 0; i < 40; i++) { stepPlayer(p, cmd(), FIXED_DT); c ||= p.concussed; }
    return c;
  };
  assert.equal(hit(4.8), true);
  assert.equal(hit(0), false);
});
