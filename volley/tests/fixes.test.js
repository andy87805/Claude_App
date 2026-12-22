// 第二輪修正：發球規則、攔網方向、跳發風險、衝刺體力、撞倒隊友、舉球吸附、1v1 AI
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, takeEvents } from '../src/sim/match.js';
import { createPlayer, stepPlayer, emptyCommand } from '../src/sim/player.js';
import { createRally, registerTouch, registerNetCross } from '../src/sim/rules.js';
import { resolveHit, serveTiming, solveArcOverNet, snapSetAim } from '../src/sim/hit.js';
import { createRng } from '../src/sim/rng.js';
import { FIXED_DT, RUN_SPEED, NET_HEIGHT, GRAVITY, BALL_RADIUS } from '../src/sim/constants.js';
import { createBrain, brainCommand } from '../src/ai/ai.js';

const cfg = (over = {}) => ({ mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: null, seed: 7, ...over });
const cmd = (over = {}) => ({ ...emptyCommand(), ...over });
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

test('體力用光後一直按著 Shift，不會一下衝刺一下跑步地抖動', () => {
  const p = createPlayer({ id: 'a', team: 0, number: 1, isHuman: true, pos: { x: -5, y: 0, z: -6 } });
  p.stamina = 1;
  const c = cmd({ move: { x: 0, z: 1 }, sprint: true });
  for (let i = 0; i < 30; i++) stepPlayer(p, c, FIXED_DT);
  for (let i = 0; i < 45; i++) {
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

test('攔網一定把球往對方場地送，不管球當時往哪邊飛', () => {
  for (const vx of [-20, 0, 5]) {
    const v0 = resolveHit({ team: 0 }, { pos: { x: 0.2, y: 2.6, z: 0 }, vel: { x: vx, y: 0, z: 0 } }, 'block', { x: 5, z: 0 }, 1, createRng(1));
    assert.ok(v0.x > 0, `隊伍 0 攔網，球速 ${vx} → ${v0.x}`);
    const v1 = resolveHit({ team: 1 }, { pos: { x: -0.2, y: 2.6, z: 0 }, vel: { x: -vx, y: 0, z: 0 } }, 'block', { x: -5, z: 0 }, 1, createRng(1));
    assert.ok(v1.x < 0, `隊伍 1 攔網，球速 ${-vx} → ${v1.x}`);
  }
});

function serveWith(m, { hold, jump }) {
  while (m.phase !== 'serving') stepMatch(m, {}, FIXED_DT);
  const n = Math.round(hold / FIXED_DT);
  for (let i = 0; i <= n; i++) {
    stepMatch(m, { [m.serverId]: cmd({ hitHeld: i < n, jump: jump && i === 2, aim: { x: 6, z: 0 } }) }, FIXED_DT);
  }
  return takeEvents(m).find((e) => e.type === 'hit');
}

test('跳發的擊球事件帶有 jump 旗標，普通發球沒有', () => {
  assert.equal(serveWith(createMatch(cfg()), { hold: 0.85, jump: true }).jump, true);
  assert.equal(serveWith(createMatch(cfg()), { hold: 0.85, jump: false }).jump, false);
});

test('跳發要抓時機：甜蜜點才準，太早或蓄到滿都會明顯變不準', () => {
  assert.equal(serveTiming(0.85), 1);
  assert.ok(serveTiming(0.4) < 0.1);
  assert.ok(serveTiming(1) < 0.6);
  const spread = (hold) => {
    let max = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const m = createMatch(cfg({ seed }));
      serveWith(m, { hold, jump: true });
      max = Math.max(max, Math.abs(m.ball.vel.z / m.ball.vel.x) * 15);
    }
    return max;
  };
  assert.ok(spread(0.4) > spread(0.85) * 2, `早放 ${spread(0.4).toFixed(2)}，甜蜜點 ${spread(0.85).toFixed(2)}`);
});

test('跳發抓準時機比站立發球快', () => {
  const sp = (jump) => { const m = createMatch(cfg()); serveWith(m, { hold: 0.85, jump }); return Math.hypot(m.ball.vel.x, m.ball.vel.z); };
  assert.ok(sp(true) > sp(false) + 1, `跳發 ${sp(true).toFixed(1)}，站發 ${sp(false).toFixed(1)}`);
});

test('高弧線回球會自動拉高到過得了網', () => {
  for (const [from, to] of [[{ x: -1, y: 0.9, z: 0 }, { x: 1.5, y: 0.1, z: 0 }], [{ x: -8, y: 0.5, z: 2 }, { x: 1.5, y: 0.1, z: -3 }]]) {
    const v = solveArcOverNet(from, to, 4.5);
    const t = -from.x / v.x;
    const y = from.y + v.y * t - 0.5 * GRAVITY * t * t;
    assert.ok(y > NET_HEIGHT + BALL_RADIUS, `過網高度 ${y.toFixed(2)}`);
  }
});

test('魚躍撞到隊友會把隊友撞倒，並送出事件', () => {
  const m = rallyState((mm) => {
    mm.ball.pos = { x: 6, y: 8, z: 3 };
    mm.ball.vel = { x: 0, y: 3, z: 0 };
    get(mm, 't0p0').pos = { x: -5, y: 0, z: 0 };
    get(mm, 't0p1').pos = { x: -5, y: 0, z: 1.5 };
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

test('舉球瞄準自己半場時吸附到最近隊友的攻擊位置；評價越好吸得越多', () => {
  const setter = { id: 't0p0', team: 0, pos: { x: -1.5, y: 0, z: 0 } };
  const mates = [setter, { id: 't0p1', team: 0, pos: { x: -4, y: 0, z: 2.5 } }, { id: 't0p2', team: 0, pos: { x: -4, y: 0, z: -2.5 } }];
  const aim = { x: -2.5, z: 1.2 };
  const good = snapSetAim(setter, mates, aim, 1, 'normal');
  const bad = snapSetAim(setter, mates, aim, 0.2, 'normal');
  const spot = { x: -1.6, z: 2.5 };
  const d = (a) => Math.hypot(a.x - spot.x, a.z - spot.z);
  assert.ok(d(good) < d(bad) && d(bad) < d(aim), `${d(good)} ${d(bad)} ${d(aim)}`);
  assert.ok(d(snapSetAim(setter, mates, aim, 1, 'easy')) < d(snapSetAim(setter, mates, aim, 1, 'hard')));
  assert.deepEqual(snapSetAim(setter, mates, { x: 5, z: 1 }, 1, 'easy'), { x: 5, z: 1 }, '瞄對面（二次攻擊）不吸附');
  assert.deepEqual(snapSetAim(setter, [setter], aim, 1, 'easy'), aim, '沒有隊友就不吸附');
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
  assert.ok(share > 0.25 && share < 0.8, `發球方得分比例 ${share.toFixed(2)}（${total} 分）`);
});
