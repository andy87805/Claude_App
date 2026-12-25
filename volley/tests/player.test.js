import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, stepPlayer, emptyCommand, jumpGauge } from '../src/sim/player.js';
import { FIXED_DT, RUN_SPEED, SPRINT_SPEED, SPRINT_COST, STAMINA_MAX, JUMP_CHARGE_TIME, JUMP_FULL_TIME, JUMP_HEIGHT, BAM_HEIGHT, BAM_WINDOW, JUMP_DRAIN, SPRINT_LATE, DOWN_TIME, GROGGY_TIME, STAMINA_LOW, ROLL_TIME, ROLL_UP } from '../src/sim/constants.js';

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

test('側移時不能衝刺；蓄跳蓄到一半才按衝刺也來不及，先衝再蓄可以', () => {
  const move = { x: 0, z: 1 }, late = make(), early = make(), side = make();
  run(late, cmd({ move, jump: true }), SPRINT_LATE + 0.05); run(late, cmd({ move, jump: true, sprint: true }), 0.2);
  assert.ok(speed(late) <= RUN_SPEED + 0.01, `${speed(late)}`);
  run(early, cmd({ move, sprint: true }), 0.1); run(early, cmd({ move, jump: true, sprint: true }), 0.5);
  assert.ok(speed(early) > SPRINT_SPEED - 0.01, `${speed(early)}`);
  run(side, cmd({ move, strafe: true, sprint: true, aim: { x: 0, z: 0 } }), 0.4);
  assert.ok(speed(side) <= RUN_SPEED + 0.01, `${speed(side)}`);
});

test('在空中按三次跳會摔倒，兩次不會', () => {
  const tap = (n) => {
    const p = make();
    stepPlayer(p, cmd({ jump: true }), FIXED_DT); stepPlayer(p, cmd(), FIXED_DT);
    let fell = false;
    for (let i = 0; i < n; i++) for (const jump of [true, false]) { stepPlayer(p, cmd({ jump }), FIXED_DT); fell ||= p.fumbled; }
    return fell;
  };
  assert.equal(tap(2), false); assert.equal(tap(3), true);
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
  run(p, cmd({ move: { x: 0, z: 1 } }), 0.6);
  assert.equal(p.state, 'down');
  run(p, cmd(), 1.0);
  assert.notEqual(p.state, 'down');
});

test('撲倒和翻滾跟原作一樣：都一開始就用全力；撲倒 0.55 秒滑約 3.8 公尺停住，翻滾滑約 4.2 公尺、停住時就站好了', () => {
  const slide = (target) => {
    const p = make({ pos: { x: -8, y: 0, z: 0 } }), d = [], far = () => Math.hypot(p.pos.x + 8, p.pos.z);
    stepPlayer(p, cmd({ dive: true, move: { x: 1, z: 0 } }), FIXED_DT, target);
    for (d.push(far()); p.state === 'dive' || p.state === 'down'; d.push(far())) stepPlayer(p, cmd(), FIXED_DT);
    return { early: d[7] / (8 * FIXED_DT), total: d.at(-1), stop: d.findIndex((x) => x > d.at(-1) - 0.001) * FIXED_DT, up: d.length * FIXED_DT };
  };
  for (const target of [null, { x: -7, z: 0 }, { x: -4, z: 0 }]) {
    const s = slide(target);
    assert.ok(Math.abs(s.early - 12.2) < 0.6 && Math.abs(s.total - 3.8) < 0.15 && Math.abs(s.stop - 0.55) < 0.05 && Math.abs(s.up - 1.05) < 0.06, JSON.stringify(s));
  }
  for (const z of [1, 2]) { // 球在身體側邊
    const s = slide({ x: -8, z });
    assert.ok(Math.abs(s.early - 11.6) < 0.6 && Math.abs(s.total - 4.2) < 0.15 && Math.abs(s.up - 0.67) < 0.05, JSON.stringify(s));
  }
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
  for (let i = 0; i < 100; i++) { stepPlayer(p, cmd(), FIXED_DT); top = Math.max(top, p.pos.y); }
  return { top, p };
}

test('跳躍：蓄越久越高，量表發白光時放開是 BAM，體力不夠就只有普通高度', () => {
  const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.12, `${msg}：${a.toFixed(2)}，應為 ${b}`);
  near(jumpAfter(0.02).top, JUMP_HEIGHT[0], '點一下');
  near(jumpAfter(JUMP_CHARGE_TIME * 0.95).top, JUMP_HEIGHT[1], '快蓄滿');
  near(jumpAfter(JUMP_CHARGE_TIME + JUMP_FULL_TIME / 2).top, JUMP_HEIGHT[1], '滿格但還沒發光');
  const lit = JUMP_CHARGE_TIME + JUMP_FULL_TIME + BAM_WINDOW / 2, bam = jumpAfter(lit);
  near(bam.top, BAM_HEIGHT, 'BAM');
  near(jumpAfter(lit, { stamina: 20 }).top, JUMP_HEIGHT[1], '體力不足');
  assert.ok(jumpAfter(2.1).top < JUMP_HEIGHT[1], '放太晚會退');
  near(jumpAfter(JUMP_CHARGE_TIME + JUMP_FULL_TIME + BAM_WINDOW + JUMP_DRAIN + 0.1).top, JUMP_HEIGHT[0], '一直不放會退到零');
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

test('撲進網子會撞暈；衝刺起跳撞上去、滑到網前就停下來都不會', () => {
  const hit = (x, input) => {
    const p = make({ pos: { x, y: 0, z: 0 } });
    p.vel.x = 4.8;
    stepPlayer(p, cmd({ move: { x: 1, z: 0 }, sprint: true, ...input }), FIXED_DT);
    let c = p.concussed;
    for (let i = 0; i < 40; i++) { stepPlayer(p, cmd(), FIXED_DT); c ||= p.concussed; }
    return c;
  };
  assert.equal(hit(-0.7, { dive: true }), true);
  assert.equal(hit(-0.7, { jump: true }), false);
  assert.equal(hit(-2.2, { dive: true }), true);
  assert.equal(hit(-4.6, { dive: true }), false);
});

test('跳躍的滯空時間與原作一致：滿跳約 1.1 秒、輕點短一些，而且空中不回體力', () => {
  const air = (hold) => {
    const p = make();
    for (let i = 0; i < Math.round(hold / FIXED_DT); i++) stepPlayer(p, cmd({ jump: true }), FIXED_DT);
    p.stamina = 50;
    let t = 0;
    do { stepPlayer(p, cmd(), FIXED_DT); t += FIXED_DT; } while (!p.onGround);
    assert.ok(p.stamina < 50.5, '空中不回體力');
    return t;
  };
  assert.ok(Math.abs(air(JUMP_CHARGE_TIME) - 1.1) < 0.05, `滿跳 ${air(JUMP_CHARGE_TIME)}`);
  assert.ok(Math.abs(air(0.25) - 0.94) < 0.05, `短蓄力 ${air(0.25)}`);
});

test('球在側邊不遠是翻滾（很快站起來），正面或太遠是撲倒；累倒要等體力回到門檻', () => {
  const dive = (target, stamina = 100) => {
    const p = make();
    p.stamina = stamina;
    stepPlayer(p, cmd({ dive: true }), FIXED_DT, target);
    const roll = p.roll;
    let t = FIXED_DT;
    while (p.state === 'dive' || p.state === 'down') { stepPlayer(p, cmd(), FIXED_DT); t += FIXED_DT; }
    return { roll, t, p };
  };
  const near = dive({ x: -5, z: 2 }), far = dive({ x: -2.4, z: 1 }), tired = dive({ x: -2.4, z: 1 }, 10);
  assert.equal(near.roll, true); assert.equal(far.roll, false);
  assert.equal(dive({ x: -3.1, z: 0 }).roll, false, '球在正面，再近也是撲倒');
  assert.equal(dive({ x: -5, z: 3 }).roll, false, '側邊但太遠');
  assert.ok(Math.abs(near.t - (ROLL_TIME + ROLL_UP)) < 0.06 && far.t > near.t + 0.3, `${near.t} ${far.t}`);
  assert.ok(tired.t > 4 && tired.p.stamina >= STAMINA_LOW, `${tired.t} ${tired.p.stamina}`);
  assert.ok(tired.p.pos.x < far.p.pos.x - 0.4, '體力低撲得比較近');
});
