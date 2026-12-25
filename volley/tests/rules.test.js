import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRally, registerTouch, registerNetCross, judgeLanding, createScore, awardPoint,
} from '../src/sim/rules.js';

const A1 = { id: 'a1', team: 0 };
const A2 = { id: 'a2', team: 0 };
const A3 = { id: 'a3', team: 0 };
const B1 = { id: 'b1', team: 1 };

function rallyOnTeam0() {
  const r = createRally(1);
  registerNetCross(r, 0, 0);
  return r;
}

test('第四次觸球犯規', () => {
  const r = rallyOnTeam0();
  assert.equal(registerTouch(r, A1, 'receive').fault, null);
  assert.equal(registerTouch(r, A2, 'set').fault, null);
  assert.equal(registerTouch(r, A3, 'spike').fault, null);
  assert.equal(registerTouch(r, A1, 'receive').fault, 'four-hits');
});

test('同一人連續觸球犯規', () => {
  const r = rallyOnTeam0();
  registerTouch(r, A1, 'receive');
  assert.equal(registerTouch(r, A1, 'set').fault, 'double-contact');
});

test('攔網不算次數，攔網者可以再觸球', () => {
  const r = createRally(1);
  registerTouch(r, B1, 'serve');
  registerNetCross(r, 0, 0);
  assert.equal(registerTouch(r, A1, 'block').fault, null);
  assert.equal(registerTouch(r, A1, 'receive').fault, null);
  assert.equal(registerTouch(r, A2, 'set').fault, null);
  assert.equal(registerTouch(r, A3, 'spike').fault, null);
});

test('過網後觸球次數重新計算', () => {
  const r = rallyOnTeam0();
  registerTouch(r, A1, 'receive');
  registerTouch(r, A2, 'set');
  registerTouch(r, A3, 'spike');
  assert.equal(registerNetCross(r, 0, 1).fault, null);
  assert.equal(r.touches, 0);
  assert.equal(r.possession, 1);
  assert.equal(registerTouch(r, B1, 'receive').fault, null);
});

test('從標誌桿外過網犯規', () => {
  const r = rallyOnTeam0();
  registerTouch(r, A1, 'spike');
  assert.equal(registerNetCross(r, 4.8, 1).fault, 'antenna');
});

test('球落在隊伍 1 的界內，隊伍 0 得分', () => {
  const r = rallyOnTeam0();
  registerTouch(r, A1, 'spike');
  assert.deepEqual(judgeLanding(r, 5, 1), { winner: 0, reason: 'in' });
});

test('出界時，最後觸球隊伍的對手得分', () => {
  const r = rallyOnTeam0();
  registerTouch(r, A1, 'spike');
  assert.deepEqual(judgeLanding(r, 12, 0), { winner: 1, reason: 'out' });
});

function play(score, seq) {
  let last;
  for (const t of seq) last = awardPoint(score, t);
  return last;
}

test('快速賽制：7-5 獲勝、7-6 未結束、9-7 獲勝', () => {
  let s = createScore('quick');
  let res = play(s, [...Array(5).fill(1), ...Array(7).fill(0)]);
  assert.equal(res.matchWon, 0);

  s = createScore('quick');
  res = play(s, [...Array(6).fill(1), ...Array(7).fill(0)]);
  assert.equal(res.setWon, null);
  assert.deepEqual(s.points, [7, 6]);
  res = play(s, [1, 0, 0]);
  assert.equal(res.matchWon, 0);
});

test('標準賽制：14 分一局、三戰兩勝', () => {
  const s = createScore('standard');
  let res = play(s, [...Array(12).fill(1), ...Array(14).fill(0)]);
  assert.equal(res.setWon, 0);
  assert.equal(res.matchWon, null);
  assert.deepEqual(s.points, [0, 0]);
  res = play(s, Array(14).fill(1));
  assert.equal(res.setWon, 1);
  assert.equal(res.matchWon, null);
  res = play(s, Array(14).fill(1));
  assert.equal(res.matchWon, 1);
  assert.deepEqual(s.sets, [1, 2]);
});

test('每局結束時記下該局比分', () => {
  const s = createScore('standard');
  play(s, [...Array(14).fill(0), ...Array(12).fill(1), ...Array(14).fill(0)]);
  assert.deepEqual(s.history, [[14, 0], [14, 12]]);
});
