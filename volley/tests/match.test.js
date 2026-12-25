import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, takeEvents, advanceFixed } from '../src/sim/match.js';
import { FIXED_DT, SERVE_ZONE, HIT_STOP, BLOCK_STOP } from '../src/sim/constants.js';
import { inServeZone } from '../src/sim/hit.js';
import { cmd, underhand } from './helpers.js';

const cfg = (over = {}) => ({ mode: '1v1', difficulty: 'normal', format: 'quick', humanTeam: null, seed: 7, ...over });

// 走完一球：低手發到 aim，再跑到得分後的停頓結束
function playServe(m, aim, extra = () => ({})) {
  const all = [];
  for (let i = 0; i < 60 * 30; i++) {
    stepMatch(m, { ...extra(m), ...underhand(m, aim) }, FIXED_DT);
    const ev = takeEvents(m);
    all.push(...ev);
    if (ev.some((e) => e.type === 'point')) {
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
  const ev = playServe(m, { x: team === 0 ? 4 : -4, z: 0 });
  const point = ev.find((e) => e.type === 'point');
  assert.equal(point.team, team);
  assert.equal(point.reason, 'in');
  assert.ok(ev.some((e) => e.type === 'hit' && e.kind === 'serve'));
});

test('球在對面時按擊球會被忽略', () => {
  const m = createMatch(cfg({ mode: '2v2' }));
  const ev = playServe(m, { x: 6, z: 0 }, (mm) =>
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
      else c.t0p0 = cmd({ move: { x: Math.sin(i), z: 0.4 }, hitHeld: true, aim: { x: 5, z: 1 } });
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

test('場地大小跟著模式：人越少越小、都是 2:1，站位、界線、標誌桿、發球區都用自己那一塊', () => {
  const wide = { '1v1': 5.2, '2v2': 6.4, '3v3': 7.2 };
  for (const [mode, w] of Object.entries(wide)) {
    const m = createMatch(cfg({ mode })), { len, wid } = m.court;
    assert.ok(Math.abs(wid * 2 - w) < 1e-9 && Math.abs(len - w) < 1e-9, mode);
    const s = m.players.find((p) => p.id === m.serverId);
    for (const p of m.players) assert.ok(Math.abs(p.pos.z) < wid && (p === s || Math.abs(p.pos.x) < len), `${mode} ${p.id} 站在場外`);
    assert.ok(inServeZone(s, m.court) && Math.abs(s.pos.x) > len);
    // 落在界線內外一點點
    const drop = (x, z) => {
      const r = createMatch(cfg({ mode }));
      r.phase = 'rally';
      for (const p of r.players) Object.assign(p.pos, { x: Math.sign(p.pos.x) * 20, z: 0 });
      Object.assign(r.rally, { possession: 1, touches: 0, lastToucherId: null, lastTeam: 0 });
      Object.assign(r.ball, { pos: { x, y: 0.3, z }, vel: { x: 0, y: -2, z: 0 } });
      for (let i = 0; i < 30 && r.phase === 'rally'; i++) stepMatch(r, {}, FIXED_DT);
      return takeEvents(r).find((e) => e.type === 'landed').in;
    };
    assert.deepEqual([drop(len + 0.1, 0), drop(len + 0.4, 0), drop(2, wid + 0.1), drop(2, wid + 0.4)], [true, false, true, false], mode);
    // 從標誌桿外面過網
    const out = createMatch(cfg({ mode }));
    out.phase = 'rally';
    for (const p of out.players) Object.assign(p.pos, { x: Math.sign(p.pos.x) * 20, z: 0 });
    Object.assign(out.rally, { possession: 0, touches: 1, lastToucherId: null, lastTeam: 0 });
    Object.assign(out.ball, { pos: { x: -0.1, y: 3, z: wid + 0.2 }, vel: { x: 8, y: 0, z: 0 } });
    stepMatch(out, {}, FIXED_DT); stepMatch(out, {}, FIXED_DT);
    assert.equal(takeEvents(out).find((e) => e.type === 'point')?.reason, 'antenna', mode);
  }
  assert.equal(createMatch(cfg({ free: true, humanTeam: 0 })).court.wid, 4.5); // 練習場用最大的
});

test('換發球時，發球員依順序輪替', () => {
  const m = createMatch(cfg({ mode: '2v2' }));
  const servers = [m.serverId];
  // 每次都把球發到界外，讓對方得分 → 每一球都換發球權
  for (let k = 0; k < 3; k++) {
    const team = m.players.find((p) => p.id === m.serverId).team;
    playServe(m, { x: team === 0 ? 14 : -14, z: 0 });
    servers.push(m.serverId);
  }
  assert.deepEqual(servers, ['t0p0', 't1p0', 't0p1', 't1p1']);
});

test('只有站在發球區裡才能拋球', () => {
  const m = createMatch(cfg());
  while (m.phase !== 'serving') stepMatch(m, {}, FIXED_DT);
  const s = m.players.find((p) => p.id === m.serverId);
  const toss = () => { for (let i = 0; i < 30; i++) stepMatch(m, { [s.id]: cmd({ hitHeld: i < 20, aim: { x: 5, z: 0 } }) }, FIXED_DT); };
  s.pos.x = -(m.court.len + SERVE_ZONE.x + 0.3);
  toss();
  assert.equal(m.phase, 'serving', '太後面');
  s.pos.x = -(m.court.len - 0.5);
  toss();
  assert.equal(m.phase, 'serving', '踩進場內');
  s.pos.x = -(m.court.len + 1); s.pos.z = 3;
  stepMatch(m, {}, FIXED_DT);
  assert.ok(Math.abs(m.ball.pos.z - 3) < 0.2, '球要跟著發球員');
  toss();
  assert.equal(m.phase, 'toss');
});

test('發球：拋了沒打到、從場內起跳都算失分', () => {
  const m = createMatch(cfg());
  let ev = [];
  while (m.phase !== 'point-pause') { stepMatch(m, m.phase === 'serving' ? underhand(m, { x: 5, z: 0 }) : {}, FIXED_DT); ev.push(...takeEvents(m)); }
  assert.deepEqual(ev.filter((e) => e.type === 'point'), [{ type: 'point', team: 1, reason: 'serve-drop', serverId: 't0p0' }]);

  const f = createMatch(cfg());
  while (f.phase !== 'toss') stepMatch(f, underhand(f, { x: 5, z: 0 }), FIXED_DT);
  Object.assign(f.players[0], { pos: { x: 0.4 - f.court.len, y: 1, z: 0 }, vel: { x: 1, y: 0, z: 0 }, onGround: false, state: 'jump', takeoff: { x: 0.2 - f.court.len, z: 0 }, spikeReady: { charge: 0.8, left: 0.2 } });
  Object.assign(f.ball, { pos: { x: 0.6 - f.court.len, y: 2.8, z: 0 }, vel: { x: 0, y: -1, z: 0 } });
  takeEvents(f); stepMatch(f, { t0p0: cmd({ aim: { x: 5, z: 0 } }) }, FIXED_DT);
  assert.equal(takeEvents(f).find((e) => e.type === 'point').reason, 'foot-fault');
});

test('跳發：在空中蓄力放開打到拋出去的球，球速比低手快很多', () => {
  const m = createMatch(cfg());
  while (m.phase !== 'toss') stepMatch(m, underhand(m, { x: 5, z: 0 }), FIXED_DT);
  Object.assign(m.players[0], { pos: { x: -9.5, y: 1.1, z: 0 }, onGround: false, state: 'jump', takeoff: { x: -10, z: 0 } });
  Object.assign(m.ball, { pos: { x: -9.2, y: 3, z: 0 }, vel: { x: 0, y: 0, z: 0 } });
  takeEvents(m);
  for (let i = 0; i < 12 && m.phase === 'toss'; i++) stepMatch(m, { t0p0: cmd({ hitHeld: i < 8, aim: { x: 7, z: 0 } }) }, FIXED_DT);
  const hit = takeEvents(m).find((e) => e.type === 'hit');
  assert.equal(hit.jump, true);
  assert.ok(Math.hypot(m.ball.vel.x, m.ball.vel.z) > 9);
});

test('上一球最後亂按的擊球不會留到下一球（發球後不會被判連擊）', () => {
  const m = createMatch(cfg());
  // 發球飛行中一路狂按擊球（球在對面 → 全部忽略），直到落地得分
  const ev1 = playServe(m, { x: 4, z: 0 }, (mm) => (mm.phase === 'rally' && mm.ball.pos.x > 0 ? { t0p0: cmd({ hit: true }) } : {}));
  assert.equal(ev1.find((e) => e.type === 'point').team, 0);
  // 下一球還是 t0p0 發球，這次什麼都不按
  assert.equal(m.serverId, 't0p0');
  const ev2 = playServe(m, { x: 4, z: 0 });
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

test('走到網前停下再原地起跳攔網，不會撞暈', () => {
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
  assert.ok(!ev.some((e) => e.type === 'concussed'), JSON.stringify(ev));
});

test('撲進網子：不算失分，但會撞暈倒地；衝刺起跳撞上去不會暈', () => {
  const crash = (input) => {
    const m = rallyState((mm) => {
      mm.ball.pos = { x: 6, y: 6, z: 3 };
      mm.ball.vel = { x: 0, y: 3, z: 0 };
      mm.rally.possession = 1;
    });
    const p = m.players.find((q) => q.id === 't0p0');
    p.pos = { x: -0.7, y: 0, z: 0 };
    p.vel = { x: 4.5, y: 0, z: 0 };
    const ev = [];
    for (let i = 0; i < 50; i++) { stepMatch(m, { t0p0: cmd({ move: { x: 1, z: 0 }, sprint: true, ...(i === 0 ? input : {}) }) }, FIXED_DT); ev.push(...takeEvents(m)); }
    assert.ok(!ev.some((e) => e.type === 'point'));
    return ev.some((e) => e.type === 'concussed' && e.playerId === 't0p0');
  };
  assert.equal(crash({ dive: true }), true);
  assert.equal(crash({ jump: true }), false);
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
  stepMatch(m, { t0p0: cmd({ aim: { x: 5, z: 0 } }) }, FIXED_DT);
  const hit = takeEvents(m).find((e) => e.type === 'hit');
  assert.ok(hit, '沒有擊球');
  assert.equal(hit.kind, 'spike');
});

// t0p0 在網前空中，球就在頭上
function inAir(over = {}) {
  const m = rallyState((mm) => { Object.assign(mm.ball, { pos: { x: -1.2, y: 2.9, z: 0 }, vel: { x: 0, y: 0, z: 0 } }); });
  const p = m.players.find((q) => q.id === 't0p0');
  Object.assign(p, { pos: { x: -1.5, y: 1.1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, onGround: false, state: 'jump', ...over });
  takeEvents(m);
  return { m, p };
}

test('重扣會讓球和打的人定格一下，輕點不會', () => {
  const { m, p } = inAir({ spikeReady: { charge: 1, left: 0.2 } });
  stepMatch(m, { t0p0: cmd({ aim: { x: 8, z: 0 } }) }, FIXED_DT);
  assert.ok(takeEvents(m)[0].power > 0.45);
  const ball = { ...m.ball.pos }, y = p.pos.y;
  stepMatch(m, {}, FIXED_DT);
  assert.deepEqual(m.ball.pos, ball); assert.equal(p.pos.y, y);
  for (let i = 0; i < Math.ceil(HIT_STOP / FIXED_DT) + 2; i++) stepMatch(m, {}, FIXED_DT);
  assert.notDeepEqual(m.ball.pos, ball);
  const soft = inAir({ spikeReady: { charge: 0, left: 0.2 } }).m;
  stepMatch(soft, { t0p0: cmd({ aim: { x: 8, z: 0 } }) }, FIXED_DT);
  assert.equal(soft.hitStop, 0);
});

test('舉球可以先按好，球到了自動出手；空中按著前進就變二次進攻', () => {
  const run = (move, frames) => {
    const { m } = inAir();
    m.ball.pos.y = 3.6; m.players[0].vel.y = 3;
    const ev = [];
    for (let i = 0; i < frames; i++) { stepMatch(m, { t0p0: cmd({ move, setHeld: i < 5, aim: { x: 3, z: 1 } }) }, FIXED_DT); ev.push(...takeEvents(m)); }
    return ev.find((e) => e.type === 'hit');
  };
  const set = run({ x: 0, z: 0 }, 60), dump = run({ x: 1, z: 0 }, 60);
  assert.equal(set.kind, 'set'); assert.equal(set.dump, false);
  assert.equal(dump.dump, true);
});

test('攔網：舉手面對扣球會攔回去，沒舉手就過去', () => {
  const run = (diveHeld) => {
    const m = rallyState((mm) => {
      Object.assign(mm.ball, { pos: { x: 1, y: 2.3, z: 0 }, vel: { x: -15, y: -1, z: 0 } });
      Object.assign(mm.rally, { possession: 1, touches: 3, lastToucherId: 't1p0', lastTeam: 1 });
    });
    Object.assign(m.players[0], { pos: { x: -0.4, y: 1, z: 0 }, onGround: false, state: 'jump' });
    takeEvents(m);
    for (let i = 0; i < 12; i++) stepMatch(m, { t0p0: cmd({ diveHeld, aim: { x: 5, z: 0 } }) }, FIXED_DT);
    return takeEvents(m).find((e) => e.type === 'hit');
  };
  assert.equal(run(false), undefined);
  assert.deepEqual([run(true).kind, run(true).result], ['block', 'stuff']);
});

test('攔網按一下就舉到落地；手往一邊移了就固定；碰到球會定格', () => {
  const m = rallyState((mm) => {
    Object.assign(mm.ball, { pos: { x: 3, y: 2.3, z: 0 }, vel: { x: -15, y: 0.2, z: 0 } });
    Object.assign(mm.rally, { possession: 1, touches: 3, lastToucherId: 't1p0', lastTeam: 1 });
  });
  const p = m.players[0];
  Object.assign(p, { pos: { x: -0.4, y: 1, z: 0 }, vel: { x: 0, y: 2, z: 0 }, onGround: false, state: 'jump' });
  takeEvents(m);
  const aim = { x: 5, z: 0 };
  stepMatch(m, { t0p0: cmd({ diveHeld: true, move: { x: 0, z: 1 }, aim }) }, FIXED_DT);
  for (let i = 0; i < 6; i++) stepMatch(m, { t0p0: cmd({ move: { x: 0, z: -1 }, aim }) }, FIXED_DT);
  assert.ok(p.blockTime > 0 && p.blockShift > 0.3, `${p.blockTime} ${p.blockShift}`);
  for (let i = 0; i < 30 && !m.hitStop; i++) stepMatch(m, { t0p0: cmd({ aim }) }, FIXED_DT);
  assert.equal(takeEvents(m).find((e) => e.type === 'hit')?.kind, 'block');
  assert.equal(m.hitStop, BLOCK_STOP);
  for (let i = 0; i < 120; i++) stepMatch(m, {}, FIXED_DT);
  assert.equal(p.blockTime, -1);
});

test('兩個隊友在空中撞在一起會一起摔倒；並排攔網不會', () => {
  const crash = (gap) => {
    const m = rallyState((mm) => { Object.assign(mm.ball, { pos: { x: 6, y: 4, z: 0 }, vel: { x: 0, y: 3, z: 0 } }); });
    const [a, b] = m.players.filter((q) => q.team === 0);
    for (const [q, z] of [[a, 0], [b, gap]]) Object.assign(q, { pos: { x: -1, y: 0.6, z }, vel: { x: 0, y: 1, z: 0 }, onGround: false, state: 'jump' });
    stepMatch(m, {}, FIXED_DT);
    return [a, b].filter((q) => q.state === 'down').length;
  };
  assert.equal(crash(0.3), 2); assert.equal(crash(0.6), 0);
});

test('魚躍會自動撲向球', () => {
  const m = rallyState((mm) => { Object.assign(mm.ball, { pos: { x: -5, y: 1.6, z: 2.2 }, vel: { x: 0, y: 0, z: 0 } }); });
  const p = m.players[0];
  p.pos = { x: -5, y: 0, z: 0 };
  const ev = [];
  for (let i = 0; i < 40; i++) { stepMatch(m, { t0p0: cmd({ dive: i === 0, aim: { x: -2, z: 0 } }) }, FIXED_DT); ev.push(...takeEvents(m)); }
  assert.ok(p.pos.z > 0.8, `z = ${p.pos.z}`);
  assert.equal(ev.find((e) => e.type === 'hit')?.dive, true);
});

test('自由練習：只有自己一人，球落地不計分，球會回到手上', () => {
  const m = createMatch(cfg({ humanTeam: 0, free: true }));
  assert.equal(m.players.length, 1);
  const ev = [];
  for (let i = 0; i < 60 * 12; i++) { stepMatch(m, m.phase === 'serving' ? underhand(m, { x: 5, z: 0 }) : {}, FIXED_DT); ev.push(...takeEvents(m)); }
  assert.ok(ev.filter((e) => e.type === 'free-ball').length >= 2, '練了好幾球');
  assert.equal(ev.some((e) => e.type === 'point'), false);
  assert.deepEqual(m.score.points, [0, 0]);
  assert.equal(m.serverId, m.humanId);
});

test('輕按拋球：站在發球的位置不動，低手發球就碰得到', () => {
  for (const hold of [0.05, 0.1, 0.2]) {
    const m = createMatch({ ...cfg({ mode: '2v2', seed: 1 }), firstServe: 0 }), server = m.serverId, ev = [];
    for (let i = 0; i < 600 && m.phase !== 'rally' && m.phase !== 'point-pause'; i++) {
      const hitHeld = m.phase === 'serving' ? m.phaseTime > 0.3 && m.phaseTime < 0.3 + hold : m.phase === 'toss' && m.ball.vel.y < 0;
      stepMatch(m, { [server]: cmd({ hitHeld, aim: { x: 5, z: 0 } }) }, FIXED_DT);
      ev.push(...takeEvents(m));
    }
    assert.ok(ev.some((e) => e.type === 'hit' && e.kind === 'serve'), `按 ${hold} 秒碰不到球`);
  }
});
