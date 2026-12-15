import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, takeEvents, advanceFixed } from '../src/sim/match.js';
import { emptyCommand } from '../src/sim/player.js';
import { FIXED_DT } from '../src/sim/constants.js';

const cfg = (over = {}) => ({ mode: '1v1', difficulty: 'normal', format: 'quick', humanTeam: null, seed: 7, ...over });
const cmd = (over = {}) => ({ ...emptyCommand(), ...over });

// 走完一球：等到可以發球、蓄力 charge 秒後放開、再跑到得分為止
function playServe(m, aim, charge, extra = () => ({})) {
  const all = [];
  let held = 0;
  for (let i = 0; i < 60 * 30; i++) {
    const commands = { ...extra(m) };
    if (m.phase === 'serving') {
      held += FIXED_DT;
      commands[m.serverId] = cmd({ hitHeld: held < charge, aim });
    }
    stepMatch(m, commands, FIXED_DT);
    const ev = takeEvents(m);
    all.push(...ev);
    if (ev.some((e) => e.type === 'point')) {
      // 跑完分數停頓，回到下一球的準備
      while (m.phase === 'point-pause') { stepMatch(m, {}, FIXED_DT); all.push(...takeEvents(m)); }
      return all;
    }
  }
  throw new Error('一球打太久沒結束');
}

test('沒人碰的發球落在對面界內，發球隊得分', () => {
  const m = createMatch(cfg());
  const server = m.serverId;
  const team = m.players.find((p) => p.id === server).team;
  const ev = playServe(m, { x: team === 0 ? 6 : -6, z: 0 }, 1.0);
  const point = ev.find((e) => e.type === 'point');
  assert.equal(point.team, team);
  assert.equal(point.reason, 'in');
  assert.ok(ev.some((e) => e.type === 'hit' && e.kind === 'serve'));
});

test('球在對面時按擊球會被忽略', () => {
  const m = createMatch(cfg({ mode: '2v2' }));
  const ev = playServe(m, { x: 6, z: 0 }, 1.0, (mm) =>
    mm.phase === 'rally' ? { t0p1: cmd({ hit: true, aim: { x: 5, z: 0 } }) } : {});
  assert.equal(ev.filter((e) => e.type === 'hit' && e.playerId === 't0p1').length, 0);
  const point = ev.find((e) => e.type === 'point');
  assert.equal(point.reason, 'in');
  assert.equal(point.team, 0);
});

test('同一個種子、同樣的指令，結果完全相同', () => {
  function run() {
    const m = createMatch(cfg({ seed: 42 }));
    for (let i = 0; i < 600; i++) {
      const c = {};
      if (m.phase === 'serving') c[m.serverId] = cmd({ hitHeld: i % 90 < 40, aim: { x: 5, z: 1 } });
      stepMatch(m, c, FIXED_DT);
    }
    return JSON.stringify(m.ball.pos);
  }
  assert.equal(run(), run());
});

test('advanceFixed 每幀最多跑 5 步', () => {
  let n = 0;
  const acc = advanceFixed(0, 2, () => { n++; });
  assert.equal(n, 5);
  assert.ok(acc < FIXED_DT);
});

test('換發球時，發球員依順序輪替', () => {
  const m = createMatch(cfg({ mode: '2v2' }));
  const servers = [m.serverId];
  // 每次都把球發到界外，讓對方得分 → 每一球都換發球權
  for (let k = 0; k < 3; k++) {
    const team = m.players.find((p) => p.id === m.serverId).team;
    playServe(m, { x: team === 0 ? 14 : -14, z: 0 }, 1.0);
    servers.push(m.serverId);
  }
  assert.deepEqual(servers, ['t0p0', 't1p0', 't0p1', 't1p1']);
});

test('發球前可以沿底線左右移動，但不會走進場內', () => {
  const m = createMatch(cfg());
  while (m.phase !== 'serving') stepMatch(m, {}, FIXED_DT);
  const s = m.players.find((p) => p.id === m.serverId);
  const x0 = s.pos.x;
  for (let i = 0; i < 60 * 3; i++) stepMatch(m, { [s.id]: cmd({ move: { x: 1, z: 1 } }) }, FIXED_DT);
  assert.equal(m.phase, 'serving');
  assert.equal(s.pos.x, x0, '發球員不能往場內走');
  assert.ok(s.pos.z > 3 && s.pos.z <= 4.3, `z = ${s.pos.z}`);
  assert.ok(Math.abs(m.ball.pos.z - (s.pos.z + 0.2)) < 1e-9, '球要跟著發球員');
});

test('上一球最後亂按的擊球不會留到下一球（發球後不會被判連擊）', () => {
  const m = createMatch(cfg());
  // 發球飛行中一路狂按擊球（球在對面 → 全部忽略），直到落地得分
  const ev1 = playServe(m, { x: 6, z: 0 }, 1.0, (mm) => (mm.phase === 'rally' && mm.ball.pos.x > 0 ? { t0p0: cmd({ hit: true }) } : {}));
  assert.equal(ev1.find((e) => e.type === 'point').team, 0);
  // 下一球還是 t0p0 發球，這次什麼都不按
  assert.equal(m.serverId, 't0p0');
  const ev2 = playServe(m, { x: 6, z: 0 }, 1.0);
  const point = ev2.find((e) => e.type === 'point');
  assert.equal(point.reason, 'in', `得分原因：${point.reason}`);
  assert.equal(ev2.filter((e) => e.type === 'hit').length, 1);
});

// 把比賽直接擺到回合中的某個狀態
function rallyState(over) {
  const m = createMatch(cfg({ mode: '2v2' }));
  m.phase = 'rally';
  m.phaseTime = 0;
  Object.assign(m.rally, { possession: 0, touches: 1, lastToucherId: 't0p1', lastTeam: 0 });
  over(m);
  return m;
}

test('走到網前停下再原地起跳攔網，不算觸網', () => {
  const m = rallyState((mm) => {
    mm.ball.pos = { x: 6, y: 6, z: 3 };
    mm.ball.vel = { x: 0, y: 3, z: 0 };
    mm.rally.possession = 1;
  });
  const p = m.players.find((q) => q.id === 't0p0');
  p.pos = { x: -1.5, y: 0, z: 0 };
  for (let i = 0; i < 60; i++) stepMatch(m, { t0p0: cmd({ move: { x: 1, z: 0 } }) }, FIXED_DT);
  assert.ok(p.pos.x > -0.25, `沒走到網前：${p.pos.x}`);
  stepMatch(m, { t0p0: cmd({ jump: true }) }, FIXED_DT);
  const ev = [];
  for (let i = 0; i < 50; i++) { stepMatch(m, {}, FIXED_DT); ev.push(...takeEvents(m)); }
  assert.ok(!ev.some((e) => e.type === 'point' && e.reason === 'net'), JSON.stringify(ev));
});

test('助跑衝向網子起跳仍然算觸網', () => {
  const m = rallyState((mm) => {
    mm.ball.pos = { x: 6, y: 6, z: 3 };
    mm.ball.vel = { x: 0, y: 3, z: 0 };
    mm.rally.possession = 1;
  });
  const p = m.players.find((q) => q.id === 't0p0');
  p.pos = { x: -1.2, y: 0, z: 0 };
  p.vel = { x: 4.5, y: 0, z: 0 };
  const ev = [];
  stepMatch(m, { t0p0: cmd({ move: { x: 1, z: 0 }, jump: true }) }, FIXED_DT);
  for (let i = 0; i < 50; i++) { stepMatch(m, { t0p0: cmd({ move: { x: 1, z: 0 } }) }, FIXED_DT); ev.push(...takeEvents(m)); }
  assert.ok(ev.some((e) => e.type === 'point' && e.reason === 'net'), JSON.stringify(ev));
});

test('己方持球時在網前空中擊球是扣球，不會被當成攔網忽略', () => {
  const m = rallyState((mm) => {
    mm.ball.pos = { x: -0.6, y: 2.6, z: 0 };
    mm.ball.vel = { x: 0, y: 0, z: 0 };
  });
  const p = m.players.find((q) => q.id === 't0p0');
  p.pos = { x: -0.7, y: 0.6, z: 0 };
  p.vel = { x: 0, y: 0.5, z: 0 };
  p.onGround = false;
  p.state = 'jump';
  stepMatch(m, { t0p0: cmd({ hit: true, aim: { x: 5, z: 0 } }) }, FIXED_DT);
  const hit = takeEvents(m).find((e) => e.type === 'hit');
  assert.ok(hit, '沒有擊球');
  assert.equal(hit.kind, 'spike');
});
