import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, takeEvents, pace, POINT_PAUSE } from '../src/sim/match.js';
import { createTape } from '../src/sim/replay.js';
import { createBrain, brainCommand } from '../src/ai/ai.js';
import { FIXED_DT, SLOW_PACE, SLOW_SPAN } from '../src/sim/constants.js';

/** 電腦對打，每得一分呼叫 onPoint(m, tape, trace)；trace 是這一球每一步的球位置 */
function rallies(seed, points, onPoint) {
  const m = createMatch({ mode: '2v2', difficulty: 'normal', format: 'standard', humanTeam: null, seed });
  const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, 'normal')])), tape = createTape();
  let trace = [], n = 0;
  for (let i = 0; i < 60 * 400 && n < points; i++) {
    const cmds = Object.fromEntries(m.players.map((p) => [p.id, brainCommand(brains[p.id], m)]));
    const before = m.phase;
    if (before === 'pre-serve') trace = [];
    tape.record(m, cmds);
    stepMatch(m, cmds, FIXED_DT);
    trace.push(JSON.stringify([m.time, m.ball.pos, m.players.map((p) => p.pos)]));
    const ev = takeEvents(m);
    if (m.phase === 'point-pause' && m.phaseTime >= 1) { onPoint(m, tape, trace, ev); n++; while (m.phase === 'point-pause') { tape.record(m, {}); stepMatch(m, {}, FIXED_DT); takeEvents(m); } }
  }
  assert.equal(n, points);
}

test('重播：跟剛才那一球一模一樣，不會動到正在打的比賽', () => {
  let played = 0;
  rallies(3, 8, (m, tape, trace) => {
    if (!tape.worth) return;
    const before = JSON.stringify(m.score), r = tape.play(), at = [];
    while (!r.done) { r.next(); takeEvents(r.match); at.push(JSON.stringify([r.match.time, r.match.ball.pos, r.match.players.map((p) => p.pos)])); }
    assert.ok(at.length > 60 && at.length < 60 * 9, `長度 ${at.length}`);
    const i = trace.indexOf(at[0]);
    assert.ok(i >= 0, '找不到重播的起點');
    assert.deepEqual(at, trace.slice(i, i + at.length));
    assert.equal(r.match.phase, 'point-pause');
    assert.equal(JSON.stringify(m.score), before);
    played++;
  });
  assert.ok(played >= 3, `只重播了 ${played} 球`);
});

test('發球直接得分或失誤不重播', () => {
  const m = createMatch({ mode: '2v2', difficulty: 'normal', format: 'standard', humanTeam: null, seed: 1 }), tape = createTape();
  Object.assign(m, { phase: 'rally', phaseTime: 0 });
  Object.assign(m.ball, { pos: { x: 6, y: 1, z: 0 }, vel: { x: 2, y: 0, z: 0 } });
  m.rally.lastTeam = 0; m.rally.possession = 1;
  while (m.phase !== 'point-pause') { tape.record(m, {}); stepMatch(m, {}, FIXED_DT); }
  tape.record(m, {});
  assert.equal(tape.worth, false);
});

test('強打得分後先放慢動作，輕球不會', () => {
  const m = { phase: 'point-pause', heavy: true, phaseTime: 0.1 };
  assert.equal(pace(m), SLOW_PACE);
  assert.equal(pace({ ...m, phaseTime: SLOW_SPAN }), 1);
  assert.equal(pace({ ...m, heavy: false }), 1);
  assert.equal(pace({ ...m, phase: 'rally' }), 1);
  const real = POINT_PAUSE + SLOW_SPAN / SLOW_PACE - SLOW_SPAN;
  assert.ok(Math.abs(real - 3.2) < 0.05, `強打得分到下一球 ${real}`);
});
