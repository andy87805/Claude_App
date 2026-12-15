import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, takeEvents } from '../src/sim/match.js';
import { emptyCommand } from '../src/sim/player.js';
import { predictLanding } from '../src/sim/ball.js';
import { FIXED_DT } from '../src/sim/constants.js';
import { createBrain, brainCommand } from '../src/ai/ai.js';

const cfg = (over = {}) => ({ mode: '1v1', difficulty: 'normal', format: 'quick', humanTeam: null, seed: 11, ...over });

// 隊伍 0 的發球員照腳本把球發到 aim，其餘由 AI 控制
function scriptedServe(m, brains, aim) {
  const commands = {};
  for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
  if (m.phase === 'serving' && m.serverId === 't0p0') {
    commands.t0p0 = { ...emptyCommand(), hitHeld: m.phaseTime < 1.0, aim };
  }
  return commands;
}

test('AI 會往球的落點移動', () => {
  const m = createMatch(cfg());
  const brains = { t1p0: createBrain('t1p0', 'normal') };
  const aim = { x: 6, z: 3 };
  while (m.phase !== 'rally') stepMatch(m, scriptedServe(m, brains, aim), FIXED_DT);
  const land = predictLanding(m.ball);
  const me = m.players.find((p) => p.id === 't1p0');
  const d0 = Math.hypot(me.pos.x - land.x, me.pos.z - land.z);
  for (let i = 0; i < 40; i++) stepMatch(m, scriptedServe(m, brains, aim), FIXED_DT);
  const d1 = Math.hypot(me.pos.x - land.x, me.pos.z - land.z);
  assert.ok(d1 < d0 - 0.5, `距離 ${d0.toFixed(2)} → ${d1.toFixed(2)}`);
});

test('第一觸會把球傳向舉球位置', () => {
  const m = createMatch(cfg({ mode: '2v2', difficulty: 'hard' }));
  const brains = { t1p0: createBrain('t1p0', 'hard'), t1p1: createBrain('t1p1', 'hard') };
  let firstAim = null;
  for (let i = 0; i < 60 * 10 && !firstAim; i++) {
    const commands = scriptedServe(m, brains, { x: 5, z: 1 });
    stepMatch(m, commands, FIXED_DT);
    const hit = takeEvents(m).find((e) => e.type === 'hit' && e.playerId.startsWith('t1'));
    if (hit) firstAim = commands[hit.playerId].aim;
  }
  assert.ok(firstAim, '隊伍 1 沒有接到發球');
  assert.ok(Math.hypot(firstAim.x - 1, firstAim.z) < 1, `瞄準 ${JSON.stringify(firstAim)}`);
});

test('困難 AI 互打 1v1 可以打完一場快速賽', () => {
  const m = createMatch(cfg({ difficulty: 'hard', seed: 5 }));
  const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, 'hard')]));
  const points = [];
  let ended = false;
  for (let i = 0; i < 60 * 60 * 20 && !ended; i++) {
    const commands = {};
    for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
    stepMatch(m, commands, FIXED_DT);
    for (const e of takeEvents(m)) {
      if (e.type === 'point') points.push(e.reason);
      if (e.type === 'match-end') ended = true;
    }
  }
  assert.ok(ended, `沒打完，比分 ${m.score.points}`);
  const inCount = points.filter((r) => r === 'in').length;
  assert.ok(inCount >= points.length / 2, `${points.length} 分中只有 ${inCount} 分是界內得分：${points.join(',')}`);
});

test('困難 AI 2v2 很少觸網', () => {
  const m = createMatch(cfg({ mode: '2v2', difficulty: 'hard', seed: 3 }));
  const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, 'hard')]));
  const points = [];
  for (let i = 0; i < 60 * 60 * 20 && points.length < 20; i++) {
    const commands = {};
    for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
    stepMatch(m, commands, FIXED_DT);
    for (const e of takeEvents(m)) if (e.type === 'point') points.push(e.reason);
  }
  const net = points.filter((r) => r === 'net').length;
  assert.ok(net <= points.length * 0.2, `${points.length} 分中有 ${net} 分是觸網：${points.join(',')}`);
});

test('普通 AI 2v2 會真的扣球，而且回合不會無止盡', () => {
  let spikes = 0, points = 0, time = 0;
  for (const seed of [1, 3, 7]) {
    const m = createMatch(cfg({ mode: '2v2', difficulty: 'normal', seed }));
    const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, 'normal')]));
    while (m.time < 120) {
      const commands = {};
      for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
      stepMatch(m, commands, FIXED_DT);
      for (const e of takeEvents(m)) {
        if (e.type === 'hit' && e.kind === 'spike') spikes++;
        if (e.type === 'point') points++;
      }
    }
    time += m.time;
  }
  assert.ok(spikes >= 10, `360 秒只扣了 ${spikes} 球`);
  assert.ok(time / points < 20, `平均每分 ${(time / points).toFixed(1)} 秒（${points} 分）`);
});

// 兩隊各用指定難度打 seconds 秒，回傳兩隊得分
function playPair(d0, d1, seed, seconds) {
  const m = createMatch(cfg({ mode: '2v2', seed }));
  const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, p.team === 0 ? d0 : d1)]));
  const pts = [0, 0];
  while (m.time < seconds && m.phase !== 'match-over') {
    const commands = {};
    for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
    stepMatch(m, commands, FIXED_DT);
    for (const e of takeEvents(m)) if (e.type === 'point') pts[e.team]++;
  }
  return pts;
}

test('AI 強弱不受所在半場影響：困難在哪一邊都贏簡單，同難度互打勢均力敵', () => {
  const sum = (d0, d1, seeds) => seeds.map((s) => playPair(d0, d1, s, 120)).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]);
  const hardLeft = sum('hard', 'easy', [1, 2, 3]);
  assert.ok(hardLeft[0] > hardLeft[1], `困難在隊伍 0：${hardLeft}`);
  const hardRight = sum('easy', 'hard', [1, 2, 3]);
  assert.ok(hardRight[1] > hardRight[0], `困難在隊伍 1：${hardRight}`);
  const even = sum('easy', 'easy', [1, 2, 3, 4]);
  const share = even[0] / (even[0] + even[1]);
  assert.ok(share > 0.3 && share < 0.7, `簡單互打，隊伍 0 得分比例 ${share.toFixed(2)}（${even}）`);
});

test('同難度 2v2 快速賽打得完（不會一直輪流得分到永遠 deuce）', () => {
  for (const [d, seed] of [['normal', 1], ['normal', 2], ['hard', 1], ['hard', 2]]) {
    const m = createMatch(cfg({ mode: '2v2', seed }));
    const brains = Object.fromEntries(m.players.map((p) => [p.id, createBrain(p.id, d)]));
    while (m.time < 15 * 60 && m.phase !== 'match-over') {
      const commands = {};
      for (const [id, b] of Object.entries(brains)) commands[id] = brainCommand(b, m);
      stepMatch(m, commands, FIXED_DT);
      takeEvents(m);
    }
    assert.equal(m.phase, 'match-over', `${d} 種子 ${seed}：15 分鐘後比分 ${m.score.points}`);
  }
});
