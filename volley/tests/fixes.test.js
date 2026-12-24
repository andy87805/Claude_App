// 第二輪修正：發球規則、衝刺體力、撞倒隊友、1v1 AI
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, takeEvents } from '../src/sim/match.js';
import { createPlayer, stepPlayer } from '../src/sim/player.js';
import { createRally, registerTouch, registerNetCross } from '../src/sim/rules.js';
import { cmd } from './helpers.js';
import { FIXED_DT, RUN_SPEED } from '../src/sim/constants.js';
import { createBrain, brainCommand } from '../src/ai/ai.js';

const cfg = (over = {}) => ({ mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: null, seed: 7, ...over });
const get = (m, id) => m.players.find((p) => p.id === id);

function rallyState(over, config = {}) {
  const m = createMatch(cfg(config));
  m.phase = 'rally';
  m.phaseTime = 0;
  Object.assign(m.rally, { possession: 0, touches: 1, lastToucherId: 't0p1', lastTeam: 0, serveInFlight: false });
  over(m);
  takeEvents(m);
  return m;
}

test('體力用光後一直按著衝刺，不會一下衝刺一下跑步地抖動', () => {
  const p = createPlayer({ id: 'a', team: 0, number: 1, isHuman: true, pos: { x: -5, y: 0, z: -6 } });
  p.stamina = 1;
  const c = cmd({ move: { x: 0, z: 1 }, sprint: true });
  for (let i = 0; i < 30; i++) stepPlayer(p, c, FIXED_DT);
  for (let i = 0; i < 18; i++) {
    stepPlayer(p, c, FIXED_DT);
    assert.ok(Math.hypot(p.vel.x, p.vel.z) <= RUN_SPEED + 0.01, `第 ${i} 步速度 ${Math.hypot(p.vel.x, p.vel.z)}`);
  }
});

test('發球還沒過網，發球方隊友碰到球＝犯規', () => {
  const r = createRally(0);
  registerTouch(r, { id: 't0p0', team: 0 }, 'serve');
  assert.equal(registerTouch(r, { id: 't0p1', team: 0 }, 'receive').fault, 'serve-touch');
});

test('發球過網之後就不再受「發球方不能碰」限制', () => {
  const r = createRally(0);
  registerTouch(r, { id: 't0p0', team: 0 }, 'serve');
  registerNetCross(r, 0, 1);
  assert.equal(registerTouch(r, { id: 't1p0', team: 1 }, 'receive').fault, null);
  registerNetCross(r, 0, 0);
  assert.equal(registerTouch(r, { id: 't0p1', team: 0 }, 'receive').fault, null);
});

test('發球掛網時，AI 隊友不會去碰而犯規', () => {
  const m = rallyState((mm) => {
    Object.assign(mm.rally, { possession: 0, touches: 1, lastToucherId: 't0p0', lastTeam: 0, serveInFlight: true });
    mm.ball.pos = { x: -0.3, y: 2.2, z: 0 };
    mm.ball.vel = { x: -1, y: 1, z: 0 };
    get(mm, 't0p1').pos = { x: -1.2, y: 0, z: 0 };
  }, { difficulty: 'hard' });
  const brain = createBrain('t0p1', 'hard');
  const ev = [];
  while (m.phase === 'rally') { stepMatch(m, { t0p1: brainCommand(brain, m) }, FIXED_DT); ev.push(...takeEvents(m)); }
  assert.ok(!ev.some((e) => e.type === 'hit'), JSON.stringify(ev));
});

test('魚躍撞到隊友會把隊友撞倒，並送出事件', () => {
  const m = rallyState((mm) => {
    mm.ball.pos = { x: 6, y: 8, z: 3 };
    mm.ball.vel = { x: 0, y: 3, z: 0 };
    get(mm, 't0p0').pos = { x: -5, y: 0, z: 0 };
    get(mm, 't0p1').pos = { x: -5, y: 0, z: 1.2 };
  });
  const ev = [];
  for (let i = 0; i < 25; i++) {
    stepMatch(m, { t0p0: cmd({ move: { x: 0, z: 1 }, dive: i === 0 }) }, FIXED_DT);
    ev.push(...takeEvents(m));
  }
  assert.equal(get(m, 't0p1').state, 'down');
  assert.deepEqual(ev.filter((e) => e.type === 'knockdown').map((e) => [e.playerId, e.byId]), [['t0p1', 't0p0']]);
});

test('魚躍沒撞到人時，隊友不會倒', () => {
  const m = rallyState((mm) => {
    mm.ball.pos = { x: 6, y: 8, z: 3 };
    mm.ball.vel = { x: 0, y: 3, z: 0 };
    get(mm, 't0p0').pos = { x: -5, y: 0, z: 0 };
    get(mm, 't0p1').pos = { x: -5, y: 0, z: -3 };
  });
  for (let i = 0; i < 25; i++) stepMatch(m, { t0p0: cmd({ move: { x: 0, z: 1 }, dive: i === 0 }) }, FIXED_DT);
  assert.notEqual(get(m, 't0p1').state, 'down');
});

test('1v1 AI 對打：發球方不會每一分都贏，回球很少死在網上', () => {
  let servePoints = 0, total = 0;
  for (const [d, seed] of [['normal', 1], ['normal', 2], ['hard', 1], ['hard', 2]]) {
    const m = createMatch(cfg({ mode: '1v1', seed, difficulty: d }));
    const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, d)]));
    let serving = m.servingTeam;
    while (m.time < 600 && m.phase !== 'match-over') {
      if (m.phase === 'serving') serving = m.servingTeam;
      const commands = {};
      for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
      stepMatch(m, commands, FIXED_DT);
      for (const e of takeEvents(m)) if (e.type === 'point') { total++; if (e.team === serving) servePoints++; }
    }
    assert.equal(m.phase, 'match-over', `${d}/${seed} 沒打完：${m.score.points}`);
  }
  const share = servePoints / total;
  assert.ok(share > 0.25 && share < 0.85, `發球方得分比例 ${share.toFixed(2)}（${total} 分）`);
});
