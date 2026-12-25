import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  solveArc, solveArcOverNet, solveDrive, inReach, receiveVelocity, setVelocity, setTime, dumpVelocity, attackHit, underhandServe, tossVelocity, blockHit, heightAtNet,
} from '../src/sim/hit.js';
import { createBall, stepBall } from '../src/sim/ball.js';
import { BALL_RADIUS, NET_HEIGHT, REACH, HEAD_TOP, RECEIVE_APEX, DIVE_APEX, SET_POINT, SPRINT_SPEED, FLOAT_SPEED, TOSS_RUN } from '../src/sim/constants.js';

// 用比賽真正的球物理飛一趟：落點、最高點、有沒有掛網
function fly(from, hit) {
  const b = Object.assign(createBall(from), { vel: { ...(hit.vel ?? hit) }, spin: hit.spin ?? null, wobble: hit.wobble ?? null });
  let apex = from.y, net = false;
  for (let t = 1 / 600; t < 10; t += 1 / 600) {
    const r = stepBall(b, 1 / 600);
    apex = Math.max(apex, b.pos.y); net ||= r.hitNet;
    if (r.landed) return { ...r.landed, apex, t, net };
  }
  return null;
}
const near = (r, aim, d = 0.05) => assert.ok(Math.hypot(r.x - aim.x, r.z - aim.z) < d, `落點 ${JSON.stringify(r)}，應為 ${JSON.stringify(aim)}`);
const speed = (h) => Math.hypot(h.vel.x, h.vel.z);
const HIGH = { x: -2, y: 2.9, z: 0 }; // 跳起來在網前的擊球點

test('solveArc 打到目標且最高點正確', () => {
  const from = { x: -6, y: 1, z: 0 }, to = { x: -1, y: BALL_RADIUS, z: 1 };
  const r = fly(from, solveArc(from, to, 4.5));
  near(r, to);
  assert.ok(Math.abs(r.apex - 4.5) < 0.05, `最高點 ${r.apex}`);
});

test('solveDrive 打到目標', () => {
  const from = { x: -0.5, y: 3.0, z: 0 }, to = { x: 6, y: BALL_RADIUS, z: 2 };
  near(fly(from, solveDrive(from, to, 20)), to);
});

test('碰得到球的範圍：身體周圍，包含頭頂上方', () => {
  const p = { pos: { x: 0, y: 0, z: 0 } };
  assert.equal(inReach(p, { x: REACH - 0.05, y: 1, z: 0 }), true);
  assert.equal(inReach(p, { x: REACH + 0.05, y: 1, z: 0 }), false);
  assert.equal(inReach(p, { x: 0, y: 2.2, z: 0 }), true);
  assert.equal(inReach(p, { x: 0, y: 2.4, z: 0 }), false);
});

test('撲出去時身體往前躺平：正前方碰得比較遠，背後不變', () => {
  const p = { pos: { x: 0, y: 0, z: 0 }, facing: 0, state: 'dive', stateTime: 0.3 };
  assert.equal(inReach(p, { x: 1.7, y: 0.6, z: 0 }), true);
  assert.equal(inReach(p, { x: HEAD_TOP + REACH + 0.05, y: 0.3, z: 0 }), false);
  assert.equal(inReach(p, { x: -1.7, y: 0.6, z: 0 }), false);
  assert.equal(inReach({ ...p, stateTime: 0 }, { x: 1.7, y: 0.6, z: 0 }), false, '剛撲出去身體還是直的');
});

test('接球：落在游標的位置，高度固定；魚躍的弧線比較低', () => {
  const from = { x: -6, y: 1, z: 1 }, aim = { x: -1.5, z: 0.5 };
  const a = fly(from, receiveVelocity(from, aim)), b = fly(from, receiveVelocity(from, aim, true));
  near(a, aim); near(b, aim);
  assert.ok(Math.abs(a.apex - RECEIVE_APEX) < 0.05 && Math.abs(b.apex - DIVE_APEX) < 0.05);
});

test('舉球：量表越滿越快，時間到剛好在目標上空；瞄自己腳邊則越滿越高', () => {
  const from = { x: -1, y: 1.8, z: 0 }, aim = { x: -1.5, z: 3 };
  for (const level of [0, 0.5, 1]) {
    const b = Object.assign(createBall(from), { vel: setVelocity(from, aim, level) });
    const T = setTime(level, 3.04);
    for (let t = 0; t < T - 1e-6; t += T / 60) stepBall(b, T / 60);
    assert.ok(Math.hypot(b.pos.x - aim.x, b.pos.y - SET_POINT, b.pos.z - aim.z) < 0.05, `量表 ${level}：${JSON.stringify(b.pos)}`);
  }
  assert.ok(setTime(1, 3) < setTime(0, 3) / 3);
  assert.ok(setTime(1, 0.2) > setTime(0, 0.2));
});

test('二次進攻很快落到對面，瞄自己這邊也會送過網', () => {
  const from = { x: -0.7, y: 2.6, z: 0 };
  const r = fly(from, dumpVelocity(from, { x: 3, z: 1 }, 1));
  near(r, { x: 3, z: 1 });
  assert.ok(!r.net && r.t < 1);
  assert.ok(fly(from, dumpVelocity(from, { x: -3, z: 1 }, 0)).x > 0);
});

test('扣球：蓄力、助跑、前壓都會更快，後拉沒有差別；都打得到瞄準的地方', () => {
  const aim = { x: 7, z: 1 };
  const v = (o) => speed(attackHit(HIGH, aim, { charge: 1, ...o }));
  const base = v({});
  assert.ok(v({ charge: 0 }) < v({ charge: 0.5 }) && v({ charge: 0.5 }) < base);
  assert.ok(v({ run: SPRINT_SPEED }) > base);
  assert.ok(v({ move: { x: 1, z: 0 } }) > base);
  assert.ok(Math.abs(v({ move: { x: -1, z: 0 } }) - base) < 1e-9);
  for (const o of [{ charge: 0 }, { charge: 1 }, { charge: 1, move: { x: 1, z: 0 } }]) {
    const r = fly(HIGH, attackHit(HIGH, aim, o));
    near(r, aim); assert.equal(r.net, false);
  }
});

test('貼網往近處打會自動放慢，不會掛網', () => {
  const near1 = attackHit(HIGH, { x: 1.5, z: 0 }, { charge: 1 }), deep = attackHit(HIGH, { x: 8, z: 0 }, { charge: 1 });
  assert.ok(speed(near1) < speed(deep));
  assert.equal(fly(HIGH, near1).net, false);
});

test('彎球：按 D 往右彎、按 A 往左彎，兩隊方向都相對自己', () => {
  // 往 +x 打時右手邊是 +z；往 −x 打時是 −z
  const off = (from, aim, z) => fly(from, attackHit(from, aim, { charge: 0.6, move: { x: 0, z } })).z;
  assert.ok(off(HIGH, { x: 7, z: 0 }, 1) > 0.5);
  assert.ok(off(HIGH, { x: 7, z: 0 }, -1) < -0.5);
  assert.ok(off({ ...HIGH, x: 2 }, { x: -7, z: 0 }, -1) < -0.5);
});

test('飄球：後拉發球蓄越滿越快、左右晃，落點仍在附近', () => {
  const from = { x: -9.5, y: 2.9, z: 0 }, aim = { x: 6, z: 0 };
  const h = attackHit(from, aim, { charge: 1, move: { x: -1, z: 0 }, serve: true });
  assert.ok(Math.abs(speed(h) - FLOAT_SPEED[1]) < 0.5, `速度 ${speed(h)}`);
  const soft = attackHit(from, aim, { charge: 0, move: { x: -1, z: 0 }, serve: true });
  assert.ok(Math.abs(speed(soft) - FLOAT_SPEED[0]) < 0.5, `輕點 ${speed(soft)}`);
  assert.ok(h.wobble && !h.spin);
  near(fly(from, h), aim, 0.8);
  assert.equal(attackHit(from, aim, { charge: 1, move: { x: -1, z: 0 } }).wobble, null, '扣球後拉就是普通扣球');
});

test('低手發球與底線跳發都過得了網', () => {
  const low = { x: -9.6, y: 1.2, z: 0 }, high = { x: -9.4, y: 2.9, z: 0 };
  assert.ok(heightAtNet(low, underhandServe(low, { x: 6, z: 2 })) > NET_HEIGHT + BALL_RADIUS);
  for (const charge of [0.2, 0.6, 1]) assert.ok(heightAtNet(high, attackHit(high, { x: 6, z: 0 }, { charge, serve: true }).vel) > NET_HEIGHT + BALL_RADIUS);
});

test('高弧線回球會自動拉高到過得了網', () => {
  for (const [from, to] of [[{ x: -1, y: 0.9, z: 0 }, { x: 1.5, y: 0.1, z: 0 }], [{ x: -8, y: 0.5, z: 2 }, { x: 1.5, y: 0.1, z: -3 }]]) {
    assert.ok(heightAtNet(from, solveArcOverNet(from, to, 2)) > NET_HEIGHT + BALL_RADIUS);
  }
});

test('拋球：輕按直直往上，蓄越久越高越遠，不會超過游標', () => {
  const from = { x: -10.5, y: 1, z: 0 };
  const a = tossVelocity(from, { x: 6, z: 0 }, 0.2), b = tossVelocity(from, { x: 6, z: 0 }, 1);
  assert.ok(b.y > a.y && b.x > a.x);
  assert.ok(tossVelocity(from, { x: -10, z: 0 }, 1).x < b.x);
  assert.ok(Math.abs(b.x - TOSS_RUN) < 1e-9);
  assert.equal(tossVelocity(from, { x: 6, z: 0 }, 0.1).x, 0, '輕按');
  const land = fly({ ...from }, { vel: b });
  assert.ok(land.x > -3.6 && land.x < -1.6, `滿蓄力落在 ${land.x}`);
});

test('攔網：正面對準會壓回對面，歪掉只會擦手彈起，又歪又遇到重扣會被打穿', () => {
  for (const team of [0, 1]) {
    const s = team === 0 ? 1 : -1;
    const ball = { pos: { x: 0, y: 2.2, z: 0 }, vel: { x: -s * 18, y: -2, z: 0 } };
    const stuff = blockHit(ball, team, { x: s * 4, z: 0 }, { offset: 0, aligned: 1, fresh: 1 });
    assert.equal(stuff.result, 'stuff');
    assert.ok(stuff.vel.x * s > 0 && stuff.vel.y < 0);
    const touch = blockHit(ball, team, { x: s * 4, z: 0 }, { offset: 0.7, aligned: 0.7, fresh: 0.2 });
    assert.equal(touch.result, 'touch');
    assert.ok(touch.vel.x * s < 0 && touch.vel.y > 0);
    assert.equal(blockHit(ball, team, { x: s * 4, z: 0 }, { offset: 1, aligned: 0, fresh: 0 }).result, 'break');
  }
});
