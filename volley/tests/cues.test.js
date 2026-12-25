// 由比賽狀態推出「角色該擺什麼姿勢、畫面該說什麼」的純函式
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch } from '../src/sim/match.js';
import { emptyCommand, knockDown, stepPlayer } from '../src/sim/player.js';
import { poseCue } from '../src/render/cues.js';
import { locomotionWeights, chooseAction, floorTime } from '../src/render/action.js';
import { moveAxes, isStrafe, createSprint, shoutOf, SHOUTS } from '../src/input/keys.js';
import { creditPoint, onLine, faultText, scoreSituation } from '../src/ui/announce.js';
import { DICT } from '../src/ui/text.js';
import { playerInfo, ROSTER } from '../src/data/roster.js';

const make = (over = {}) => createMatch({ mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: 0, seed: 3, ...over });

test('被撞倒會標記 knocked，起身後清掉；自己魚躍倒地不算', () => {
  const m = make();
  const p = m.players[0];
  knockDown(p);
  assert.equal(p.knocked, true);
  for (let i = 0; i < 180; i++) stepPlayer(p, emptyCommand(), 1 / 60);
  assert.equal(p.state, 'idle');
  assert.equal(p.knocked, false);
  p.stamina = 100;
  stepPlayer(p, { ...emptyCommand(), dive: true }, 1 / 60);
  while (p.state === 'dive') stepPlayer(p, emptyCommand(), 1 / 60);
  assert.equal(p.state, 'down');
  assert.equal(p.knocked, false);
});

test('選角：真人選的球員排在第一位，其他人遞補，不重複', () => {
  const m = make({ mode: '3v3', character: 2 });
  assert.equal(m.players[0].isHuman, true);
  assert.equal(playerInfo(m.players[0]).number, ROSTER[0][2].number);
  assert.deepEqual(m.players.filter((p) => p.team === 0).map((p) => p.number).sort((a, b) => a - b), [4, 7, 12]);
  assert.equal(make({ mode: '1v1' }).players[0].number, 7); // 沒選就照名單順序
  assert.deepEqual(make({ humanTeam: 1, character: 1 }).players.map((p) => p.number), [7, 4, 8, 3]);
});

test('用按鍵位置碼判斷：注音輸入法或大寫鎖定下也能移動', () => {
  assert.deepEqual(moveAxes(new Set(['KeyW', 'KeyD'])), { forward: 1, right: 1 });
  assert.deepEqual(moveAxes(new Set(['KeyW', 'KeyS', 'KeyA'])), { forward: 0, right: -1 });
  assert.deepEqual(moveAxes(new Set(['ArrowUp', 'ArrowLeft'])), { forward: 1, right: -1 });
  assert.equal(isStrafe(new Set(['ShiftRight'])), true);
  assert.equal(isStrafe(new Set(['KeyW'])), false);
  assert.equal(shoutOf('Digit1'), 1); assert.equal(shoutOf('Numpad9'), 9); assert.equal(shoutOf('KeyE'), 0);
  assert.equal(SHOUTS.length, 10);
});

test('衝刺：按住 Ctrl 或連按兩下方向鍵，放開方向鍵才停', () => {
  const s = createSprint();
  assert.equal(s.active(new Set(['KeyW', 'ControlLeft'])), true);
  assert.equal(s.active(new Set(['KeyW'])), false);
  s.press('KeyW', 1); s.press('KeyW', 1.6);
  assert.equal(s.active(new Set(['KeyW'])), false, '按太慢不算');
  s.press('KeyW', 1.7);
  assert.equal(s.active(new Set(['KeyW'])), true);
  assert.equal(s.active(new Set(['KeyD'])), true, '換方向繼續衝');
  assert.equal(s.active(new Set()), false);
  assert.equal(s.active(new Set(['KeyW'])), false);
});

test('姿勢：球往自己掉→準備接球；第二球→準備舉球；離球遠的隊友只是待命', () => {
  const m = make();
  m.phase = 'rally';
  m.ball.pos = { x: -5, y: 3, z: 0 };
  m.ball.vel = { x: 0, y: -2, z: 0 };
  m.rally.possession = 0; m.rally.touches = 0;
  const [a, b] = m.players;
  Object.assign(a.pos, { x: -5, z: 0.3 }); Object.assign(b.pos, { x: -2, z: -3 });
  const land = { x: -5, z: 0, t: 0.5 };
  assert.equal(poseCue(m, a, land).anticipate, 'receive');
  assert.equal(poseCue(m, b, land).anticipate, undefined);
  assert.equal(poseCue(m, b, land).ready, true);
  m.rally.touches = 1;
  assert.equal(poseCue(m, a, land).anticipate, 'set');
  assert.equal(poseCue(m, a, { ...land, t: 2 }).anticipate, undefined); // 還早
});

test('姿勢：自己隊持球時跳起準備扣球，舉手才是攔網；得分後一隊歡呼一隊沮喪', () => {
  const m = make();
  m.phase = 'rally';
  const p = m.players[0];
  p.onGround = false; p.pos.x = -0.6;
  m.rally.possession = 0;
  assert.equal(poseCue(m, p, null).attacking, true);
  m.rally.possession = 1;
  assert.equal(poseCue(m, p, null).attacking, undefined);
  assert.equal(chooseAction(p, 1, poseCue(m, p, null)).clip, 'air');
  p.blockTime = 0;
  assert.equal(chooseAction(p, 1, poseCue(m, p, null)).clip, 'block');
  m.phase = 'point-pause';
  assert.equal(poseCue(m, p, null, { pointTeam: 0 }).mood, 'cheer');
  assert.equal(poseCue(m, p, null, { pointTeam: 1 }).mood, 'sad');
});

test('移動動作權重總和為 1，方向正確', () => {
  for (const [f, r] of [[0, 0], [5, 0], [-3, 1], [0.5, -4], [7, 0]]) {
    const w = locomotionWeights(f, r);
    assert.ok(Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
  assert.equal(locomotionWeights(-4, 0).back, 1);
  assert.equal(locomotionWeights(7, 0).sprint, 1);
  assert.ok(locomotionWeights(0, 4).right === 1 && locomotionWeights(0, -4).left === 1);
});

test('全身動作：撞倒、魚躍、擊球、發球各自對應', () => {
  const p = { state: 'idle', stateTime: 0, onGround: true, vel: { x: 0, z: 0 }, hitKind: null, hitTime: -1, serveCharge: 0 };
  assert.equal(chooseAction(p, 1), null);
  assert.equal(chooseAction({ ...p, state: 'down', knocked: true }, 1).clip, 'knocked');
  assert.equal(chooseAction({ ...p, state: 'down' }, 1).clip, 'dive');
  assert.equal(chooseAction({ ...p, hitKind: 'spike', hitTime: 0.9 }, 1).clip, 'spike');
  assert.equal(chooseAction({ ...p, hitKind: 'spike', hitTime: 0.9 }, 5), null);
  assert.equal(chooseAction({ ...p, serveCharge: 0.4 }, 1, { serving: true }).clip, 'serve_charge');
});

test('得分算在誰頭上：扣球、發球得分、攔網、對手接噴、對手失誤', () => {
  const m = make(), at = (lastHit, lastAttack, touches = 1) => { Object.assign(m, { lastHit, lastAttack }); m.rally.touches = touches; return creditPoint(m, { team: 0, serverId: 't0p0' }); };
  const spike = { id: 't0p1', team: 0, kind: 'spike' };
  assert.deepEqual(at(spike, spike), { id: 't0p1', tag: 'spike' });
  assert.deepEqual(at({ ...spike, kind: 'serve' }, null), { id: 't0p1', tag: 'ace' });
  assert.deepEqual(at({ ...spike, kind: 'block' }, null), { id: 't0p1', tag: 'block' });
  assert.deepEqual(at({ ...spike, kind: 'set' }, null), { id: 't0p1', tag: 'point' });
  const dig = { id: 't1p0', team: 1, kind: 'receive' };
  assert.deepEqual(at(dig, spike), { id: 't0p1', tag: 'spike' }, '對手第一下沒接好');
  assert.deepEqual(at(dig, spike, 2), { id: 't1p0', tag: 'error' }, '對手傳了兩次才失誤');
  assert.deepEqual(at({ ...dig, kind: 'spike' }, null), { id: 't1p0', tag: 'error' });
  assert.deepEqual(creditPoint({ ...m, lastHit: null, lastAttack: null }, { team: 1, serverId: 't0p0' }), { id: 't0p0', tag: 'error' });
});

test('壓線與犯規文字；兩種語言的文字代號一致', () => {
  assert.equal(onLine(9.05, 0), true); assert.equal(onLine(3, -4.45), true);
  assert.equal(onLine(7, 0), false); assert.equal(onLine(9.6, 0), false); assert.equal(onLine(12, 4.5), false);
  assert.equal(faultText('in'), null); assert.equal(faultText('out'), null);
  for (const r of ['under-net', 'foot-fault', 'serve-drop', 'antenna', 'double-contact', 'four-hits', 'serve-touch']) assert.ok(DICT.en[faultText(r)] && DICT.zh[faultText(r)], r);
  assert.deepEqual(Object.keys(DICT.en).sort(), Object.keys(DICT.zh).sort());
});

test('局點與賽末點', () => {
  const m = make({ format: 'standard' });
  assert.equal(scoreSituation(m.score), null);
  m.score.points = [13, 9];
  assert.deepEqual(scoreSituation(m.score), { team: 0, kind: 'set' });
  m.score.points = [13, 13];
  assert.equal(scoreSituation(m.score), null);
  m.score.points = [13, 14]; m.score.sets = [0, 1];
  assert.deepEqual(scoreSituation(m.score), { team: 1, kind: 'match' });
  const q = make().score;
  q.points = [6, 3];
  assert.deepEqual(scoreSituation(q), { team: 0, kind: 'match' });
});

test('整場 AI 對打時，每一步的姿勢提示都對應到存在的動作', () => {
  const m = make({ humanTeam: null });
  const seen = new Set();
  for (let i = 0; i < 600; i++) {
    stepMatch(m, {}, 1 / 60);
    for (const p of m.players) { const a = chooseAction(p, m.time, { serving: m.phase === 'serving' && m.serverId === p.id, ...poseCue(m, p, null, { pointTeam: 0 }) }); if (a) seen.add(a.clip); }
  }
  assert.ok(seen.size > 0);
});

test('倒地動作配合躺的時間：短的加快起身，長的多躺一會兒，最後都會站好', () => {
  for (const total of [0.55, 0.9, 2.2]) {
    let last = -1;
    for (let t = 0; t <= total + 1e-9; t += total / 40) { const at = floorTime(t, total); assert.ok(at >= last - 1e-9); last = at; }
    assert.ok(Math.abs(last - 0.9) < 1e-6, `${total} 秒 → ${last}`);
  }
});
