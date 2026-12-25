// 整場比賽：發球流程、擊球、得分、局與比賽，以固定步長推進
import {
  FIXED_DT, COURTS, FULL_COURT, KNOCK_RADIUS, BODY_RADIUS, BALL_RADIUS, NET_HEIGHT, HEAD_TOP,
  TOSS_CHARGE_TIME, HIT_CHARGE_TIME, SET_CHARGE_TIME, DUMP_HOLD, HIT_STOP, BLOCK_STOP, SPRINT_SPEED, STAMINA_MAX, SERVE_SPOT, SLOW_PACE, SLOW_SPAN,
} from './constants.js';
import { createRng } from './rng.js';
import { createBall, stepBall, bounceBall, copyBall } from './ball.js';
import { createPlayer, stepPlayer, diveSlide, emptyCommand, knockDown, freshAction } from './player.js';
import {
  inReach, aboutToLeave, contactQuality, receiveVelocity, setVelocity, dumpVelocity, attackHit, underhandServe, tossVelocity, inServeZone, blockHit,
} from './hit.js';
import { distXZ } from './vec.js';
import { createRally, registerTouch, registerNetCross, judgeLanding, createScore, awardPoint } from './rules.js';

const TEAM_SIZE = { '1v1': 1, '2v2': 2, '3v3': 3 };
const NUMBERS = [[7, 4, 12, 21, 5], [3, 8, 15]]; // 與 src/data/roster.js 一致
// 己方半場的基本站位（x 為離網距離，之後乘上所在側的正負號），以最大的場地為準，跟著場地縮
const HOMES = {
  1: [[4.5, 0]],
  2: [[2.5, -1.2], [6.0, 1.2]],
  3: [[5.5, 0], [3.4, -2.6], [3.4, 2.6]],
};
const RECEIVE_BUFFER = 0.25; // 點一下左鍵：這段時間內球進到範圍就接
const SPIKE_BUFFER = 0.2; // 放開左鍵後，球稍晚一點進到範圍也算
const SET_QUEUE = 1.2; // 先按好舉球，球到了自動出手
const RECEIVE_Y = 1.4; // 球掉到這個高度才接（量測）
const BLOCK_HALF = 0.5; // 雙手蓋住的半寬
const PRE_SERVE = 0.1; // 量測：回位的同時吹哨，0.6 秒內就能開始蓄力
export const POINT_PAUSE = 2.7; // 量測：球落地到大家回位（強打得分另外多 0.5 秒慢動作）

export const sideSign = (team) => (team === 0 ? -1 : 1);

export function homePosition(team, index, size, court = COURTS[size]) {
  const [d, z] = HOMES[size][index].map((v) => v * court.k);
  return { x: sideSign(team) * d, y: 0, z: team === 0 ? z : -z };
}

export function createMatch(config) {
  const size = config.free ? 1 : TEAM_SIZE[config.mode];
  const court = config.free ? FULL_COURT : COURTS[size];
  const players = [];
  for (const team of config.free ? [config.humanTeam] : [0, 1]) {
    // 真人選的球員排第一，其餘照名單遞補
    const pick = config.humanTeam === team ? config.character ?? 0 : 0;
    const numbers = [NUMBERS[team][pick], ...NUMBERS[team].filter((_, i) => i !== pick)];
    for (let i = 0; i < size; i++) {
      players.push(createPlayer({
        id: `t${team}p${i}`, team, number: numbers[i],
        isHuman: config.humanTeam === team && i === 0,
        pos: homePosition(team, i, size, court),
      }));
    }
  }
  const firstServe = config.free ? config.humanTeam : config.firstServe ?? 0;
  const serveOrder = [0, 1].map((t) => players.filter((p) => p.team === t).map((p) => p.id));
  const serveIdx = [firstServe === 0 ? 0 : -1, firstServe === 1 ? 0 : -1];
  const m = {
    config, size, court, players,
    ball: createBall({ x: 0, y: 1, z: 0 }, court),
    rally: createRally(firstServe),
    score: createScore(config.format),
    servingTeam: firstServe, serveOrder, serveIdx,
    serverId: serveOrder[firstServe][0],
    humanId: players.find((p) => p.isHuman)?.id ?? null,
    phase: 'pre-serve', phaseTime: 0, time: 0,
    events: [], rng: createRng(config.seed),
    hitStop: 0, stopId: null, touchNo: 0, calls: {}, winner: null,
    heavy: false, // 最後那一下是不是強力擊球（得分後會放慢動作）
    lastHit: null, lastAttack: null, // {id, team, kind}：這一球最後碰球、最後攻擊的人
  };
  placeForServe(m);
  return m;
}

export function takeEvents(m) {
  const e = m.events;
  m.events = [];
  return e;
}

const byId = (m, id) => m.players.find((p) => p.id === id);

function placeForServe(m) {
  m.hitStop = 0;
  m.calls = {};
  m.lastHit = m.lastAttack = null;
  for (const p of m.players) {
    const i = m.serveOrder[p.team].indexOf(p.id);
    Object.assign(p.pos, homePosition(p.team, i, m.size, m.court));
    p.vel = { x: 0, y: 0, z: 0 };
    p.onGround = true; p.state = 'idle'; p.stateTime = 0; p.knocked = p.groggy = p.roll = false;
    p.facing = p.team === 0 ? 0 : Math.PI;
    Object.assign(p, freshAction()); // 上一球殘留的按鍵不能帶到下一球
  }
  const s = byId(m, m.serverId);
  s.pos.x = sideSign(s.team) * (m.court.len + SERVE_SPOT.back);
  s.pos.z = -sideSign(s.team) * SERVE_SPOT.side * m.court.k;
  s.state = 'serve';
  holdBall(m, s);
}

/** 自由練習：人留在原地，球回到手上 */
function giveBall(m) {
  const s = byId(m, m.serverId);
  m.lastHit = m.lastAttack = null;
  m.rally = createRally(s.team);
  Object.assign(s, freshAction());
  holdBall(m, s);
  setPhase(m, 'serving');
}

function holdBall(m, s) {
  Object.assign(m.ball, { pos: { x: s.pos.x - sideSign(s.team) * 0.3, y: s.pos.y + 0.95, z: s.pos.z + 0.12 }, vel: { x: 0, y: 0, z: 0 }, spin: null, wobble: null });
}

function setPhase(m, phase) {
  m.phase = phase;
  m.phaseTime = 0;
}

function scorePoint(m, team, reason) {
  if (m.config.free) { // 自由練習：不計分，球回到自己手上
    m.events.push({ type: 'free-ball', reason });
    setPhase(m, 'point-pause');
    return;
  }
  m.events.push({ type: 'point', team, reason, serverId: m.serverId }); // 這一球的發球者（下面馬上會換人）
  const res = awardPoint(m.score, team);
  if (res.setWon !== null) m.events.push({ type: 'set-end', winner: res.setWon });
  if (res.matchWon !== null) {
    m.winner = res.matchWon;
    m.events.push({ type: 'match-end', winner: res.matchWon });
  }
  // 換發球：得分隊伍若原本不是發球方，輪到下一位
  if (team !== m.servingTeam) {
    m.serveIdx[team] = (m.serveIdx[team] + 1) % m.serveOrder[team].length;
    m.servingTeam = team;
  }
  m.serverId = m.serveOrder[team][m.serveIdx[team]];
  setPhase(m, 'point-pause');
}

const live = (m) => m.phase === 'rally' || m.phase === 'toss';

/** 球員碰到球：登記觸球、送出事件、處理犯規。回傳是否可以繼續（沒犯規） */
function touch(m, p, kind, info) {
  m.touchNo += 1;
  m.lastHit = { id: p.id, team: p.team, kind };
  if (kind === 'spike' || kind === 'serve' || (kind === 'block' && info.result === 'stuff')) m.lastAttack = m.lastHit;
  p.hitKind = kind === 'serve' && p.onGround ? 'receive' : kind; // 低手發球的姿勢跟接球一樣
  p.hitTime = m.time;
  p.receiveBuffer = 0; p.spikeReady = null; p.setQueue = null; p.setting = false; p.setCharge = 0; p.charging = false; p.hitCharge = 0;
  if (kind === 'serve') {
    m.rally = createRally(p.team);
    const line = p.onGround ? p.pos : p.takeoff ?? p.pos;
    registerTouch(m.rally, p, 'serve');
    m.events.push({ type: 'hit', playerId: p.id, kind, ...info });
    setPhase(m, 'rally');
    if (Math.abs(line.x) < m.court.len && !m.config.free) { scorePoint(m, 1 - p.team, 'foot-fault'); return false; }
    return true;
  }
  const { fault } = registerTouch(m.rally, p, kind);
  m.events.push({ type: 'hit', playerId: p.id, kind, ...info });
  if (fault && !m.config.free) { scorePoint(m, 1 - p.team, fault); return false; }
  return true;
}

function launch(m, p, { vel, spin = null, wobble = null }, power = 0, stop = HIT_STOP) {
  Object.assign(m.ball, { vel, spin, wobble });
  m.heavy = power >= 0.45;
  if (m.heavy || stop !== HIT_STOP) { m.hitStop = stop; m.stopId = p.id; }
}

/** 蓄力與放開：把按鍵變成「準備好的動作」，球進到範圍時才真的出手 */
function prepare(p, cmd, dt, m) {
  if (m.config.free && m.endless) p.stamina = STAMINA_MAX;
  if (cmd.shout) m.calls[p.id] = { shout: cmd.shout, time: m.time };
  const down = p.state === 'down' || p.state === 'dive';
  // 左鍵：地上＝接球（可以一直按著）；空中＝蓄力、放開扣球
  p.receiveBuffer = cmd.hit ? RECEIVE_BUFFER : Math.max(0, p.receiveBuffer - dt);
  if (p.spikeReady && (p.spikeReady.left -= dt) <= 0) p.spikeReady = null;
  if (p.onGround || down) { p.charging = false; p.hitCharge = 0; p.spikeReady = null; } else if (cmd.hitHeld) {
    p.charging = true;
    p.hitCharge = Math.min(1, p.hitCharge + dt / HIT_CHARGE_TIME);
  } else if (p.charging || cmd.hit) {
    p.spikeReady = { charge: p.hitCharge, left: SPIKE_BUFFER };
    p.charging = false; p.hitCharge = 0;
  }
  // 空中按住前進一小段時間，舉球就變成二次進攻
  const toward = -cmd.move.x * sideSign(p.team);
  p.forwardHold = !p.onGround && toward > 0.38 ? p.forwardHold + dt : 0;
  // 舉球：按住蓄力、放開排入。地上按舉球會取消蓄跳（要跳舉就先跳再按）
  if (cmd.set && p.onGround && p.jumpHold > 0) p.jumpHold = -1;
  if (p.setQueue && (p.setQueue.left -= dt) <= 0) p.setQueue = null;
  if (down || m.phase !== 'rally') { p.setting = false; p.setCharge = 0; p.setQueue = null; } else if (cmd.setHeld) {
    p.setCharge = p.setting ? Math.min(1, p.setCharge + dt / SET_CHARGE_TIME) : 0;
    p.setting = true;
  } else if (p.setting || cmd.set) {
    p.setQueue = { level: p.setCharge, left: SET_QUEUE };
    p.setting = false; p.setCharge = 0;
  }
  // 攔網：空中按一下右鍵，手就舉到落地；A／D 把手往一邊移，移了就固定
  if (!p.onGround && !down && (cmd.diveHeld || p.blockTime >= 0)) {
    p.blockTime = p.blockTime < 0 ? 0 : p.blockTime + dt;
    if (!p.blockLean && Math.abs(cmd.move.z) > 0.3) p.blockLean = Math.sign(cmd.move.z);
    p.blockShift += (p.blockLean * 0.42 - p.blockShift) * Math.min(1, dt * 14);
  } else { p.blockTime = -1; p.blockShift = p.blockLean = 0; }
}

/** 發球前拿著球：在發球區按住左鍵蓄力，放開把球拋出去 */
function holdServe(m, s, cmd, dt) {
  if (cmd.call) s.serveCharge = 0; // 重新拿好
  const ok = s.onGround && (m.config.free || inServeZone(s, m.court));
  if (cmd.hitHeld && ok) s.serveCharge = Math.min(1, s.serveCharge + dt / TOSS_CHARGE_TIME);
  else if (s.serveCharge > 0) {
    holdBall(m, s);
    if (ok && !cmd.hitHeld) {
      m.ball.vel = tossVelocity(m.ball.pos, cmd.aim, s.serveCharge);
      m.events.push({ type: 'toss', playerId: s.id });
      s.hitKind = 'toss'; s.hitTime = m.time;
      setPhase(m, 'toss');
    }
    s.serveCharge = 0;
    return;
  }
  holdBall(m, s);
}

/** 助跑速度在擊球方向上的分量 */
const runUp = (p, aim) => {
  const dx = aim.x - p.pos.x, dz = aim.z - p.pos.z, l = Math.hypot(dx, dz) || 1;
  return Math.max(0, Math.min(SPRINT_SPEED, (p.vel.x * dx + p.vel.z * dz) / l));
};

function tryContacts(m, cmds, dt) {
  const ball = m.ball;
  for (const p of m.players) {
    if (p.state === 'down' || !inReach(p, ball.pos)) continue;
    if (ball.pos.x * sideSign(p.team) < -0.15) continue; // 只能碰自己這一側的球
    const c = cmds[p.id];
    if (m.phase === 'toss') {
      if (p.id !== m.serverId) continue;
      if (!p.onGround && p.spikeReady) {
        const quality = contactQuality(p, ball, 'serve');
        const h = attackHit(ball.pos, c.aim, { charge: p.spikeReady.charge, run: runUp(p, c.aim), move: c.move, serve: true, phase: m.rng() * 6.28 });
        if (touch(m, p, 'serve', { quality, jump: true, power: h.power, float: !!h.wobble })) launch(m, p, h, h.power);
        return;
      }
      if (p.onGround && ball.vel.y < 0 && (p.receiveBuffer > 0 || c.hitHeld) && ball.pos.y < 2.1) {
        if (touch(m, p, 'serve', { quality: 0.4, jump: false, power: 0 })) launch(m, p, { vel: underhandServe(ball.pos, c.aim) });
        return;
      }
      continue;
    }
    // 同一個人不能連續碰；自己隊的發球還沒過網也不能碰
    if (m.rally.lastToucherId === p.id && !(m.config.free && m.time - p.hitTime > 0.25)) continue;
    if (m.rally.serveInFlight && m.rally.lastTeam === p.team) continue;
    const leaving = aboutToLeave(p, ball, dt);
    if (p.state === 'dive') {
      if (touch(m, p, 'receive', { quality: 0.6, dive: true, power: 0 })) launch(m, p, { vel: receiveVelocity(ball.pos, c.aim, true) });
      return;
    }
    if (p.setQueue || (p.setting && leaving)) {
      if (ball.pos.y > p.pos.y + 2.0 && !leaving) continue; // 再等它掉下來一點
      const level = p.setQueue?.level ?? p.setCharge;
      const dump = p.forwardHold >= DUMP_HOLD;
      const quality = contactQuality(p, ball, 'set');
      if (touch(m, p, 'set', { quality, dump, power: 0 })) launch(m, p, { vel: dump ? dumpVelocity(ball.pos, c.aim, level) : setVelocity(ball.pos, c.aim, level) });
      return;
    }
    if (!p.onGround && p.spikeReady) {
      const quality = contactQuality(p, ball, 'spike');
      const { charge } = p.spikeReady;
      const h = attackHit(ball.pos, c.aim, { charge, run: runUp(p, c.aim), move: c.move });
      if (touch(m, p, 'spike', { quality, power: h.power, tip: charge < 0.15 })) launch(m, p, h, h.power);
      return;
    }
    if (p.onGround && !p.setting && (p.receiveBuffer > 0 || c.hitHeld) && (ball.pos.y <= RECEIVE_Y || leaving)) {
      const quality = contactQuality(p, ball, 'receive');
      if (touch(m, p, 'receive', { quality, power: 0 })) launch(m, p, { vel: receiveVelocity(ball.pos, c.aim) });
      return;
    }
  }
}

/** 攔網：球這一步會不會穿過某人舉在網前的手。@returns 有沒有攔到 */
function tryBlocks(m, cmds, dt) {
  const { pos, vel } = m.ball;
  for (const p of m.players) {
    if (p.blockTime < 0 || Math.abs(p.pos.x) > 1.1 || m.rally.lastTeam === p.team) continue;
    const s = -sideSign(p.team); // 往對方
    if (vel.x * s >= 0) continue; // 球要往自己這邊飛
    const plane = p.pos.x + s * 0.3;
    const next = pos.x + vel.x * dt;
    if ((pos.x - plane) * s < 0 || (next - plane) * s > BALL_RADIUS) continue;
    const z = p.pos.z + p.blockShift, off = Math.abs(pos.z - z);
    if (off > BLOCK_HALF + BALL_RADIUS || pos.y < p.pos.y + HEAD_TOP - 0.25 || pos.y > p.pos.y + HEAD_TOP + 0.85) continue;
    const aim = cmds[p.id].aim;
    // 雙手朝著游標；跟來球方向越吻合越不會被打穿
    const fl = Math.hypot(aim.x - p.pos.x, aim.z - p.pos.z) || 1, vl = Math.hypot(vel.x, vel.z) || 1;
    const dot = -((aim.x - p.pos.x) * vel.x + (aim.z - p.pos.z) * vel.z) / (fl * vl);
    const r = blockHit(m.ball, p.team, aim, {
      offset: Math.min(1, off / (BLOCK_HALF + BALL_RADIUS)), aligned: Math.max(0, Math.min(1, (dot - 0.6) / 0.35)), fresh: Math.max(0, 1 - p.blockTime / 0.5),
    });
    touch(m, p, 'block', { quality: r.quality, result: r.result, power: r.result === 'stuff' ? 0.8 : 0 });
    launch(m, p, r, r.result === 'stuff' ? 1 : 0, BLOCK_STOP);
    // 攔死的球已經在對方那一側，其餘落回自己這邊
    const over = r.result === 'stuff';
    m.ball.pos.x = s * (over ? 0.22 : -0.22);
    m.ball.pos.y = Math.max(m.ball.pos.y, NET_HEIGHT + 0.05);
    if (over) registerNetCross(m.rally, 0, 1 - p.team); // 碰到手的地方一定在網子上
    return true;
  }
  return false;
}

/** 球在 maxT 秒內最快能撲到的位置（魚躍自動朝向） */
export function diveTarget(p, ball) {
  if (inReach(p, ball.pos)) return { x: ball.pos.x, z: ball.pos.z };
  const b = copyBall(ball);
  let best = null;
  for (let t = 0; t < 1.2; t += FIXED_DT) {
    const r = stepBall(b, FIXED_DT);
    if (r.crossedNet || r.hitNet || r.under) { if (r.hitNet) break; }
    if (b.pos.x * sideSign(p.team) > 0 && b.pos.y < 1.3) {
      const d = distXZ(p.pos, b.pos);
      best = { x: b.pos.x, z: b.pos.z };
      if (d - 0.9 < diveSlide(t)) return best;
    }
    if (r.landed) break;
  }
  return best;
}

// 魚躍的人撞到站著的隊友，隊友會被撞倒
function tryKnockdowns(m) {
  for (const d of m.players) {
    if (d.state !== 'dive') continue;
    for (const p of m.players) {
      if (p === d || p.team !== d.team || !p.onGround || p.state === 'dive' || p.state === 'down') continue;
      if (distXZ(p.pos, d.pos) > KNOCK_RADIUS) continue;
      knockDown(p, d);
      m.events.push({ type: 'knockdown', playerId: p.id, byId: d.id });
    }
  }
}

/** 兩個隊友都跳起來又撞在一起：兩個都摔下來 */
function tryAirCrash(m) {
  for (let i = 0; i < m.players.length; i++) for (let j = i + 1; j < m.players.length; j++) {
    const a = m.players[i], b = m.players[j];
    if (a.team !== b.team || a.state !== 'jump' || b.state !== 'jump' || distXZ(a.pos, b.pos) > BODY_RADIUS * 1.8 || Math.abs(a.pos.y - b.pos.y) > HEAD_TOP * 0.8) continue;
    for (const [p, q] of [[a, b], [b, a]]) { knockDown(p, q); m.events.push({ type: 'knockdown', playerId: p.id, byId: q.id }); }
  }
}

/** 同隊的人不能疊在一起 */
function separate(m) {
  for (let i = 0; i < m.players.length; i++) for (let j = i + 1; j < m.players.length; j++) {
    const a = m.players[i], b = m.players[j];
    if (a.team !== b.team || !a.onGround || !b.onGround || a.state === 'dive' || b.state === 'dive') continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d >= BODY_RADIUS * 2 || d < 1e-6) continue;
    const k = (BODY_RADIUS * 2 - d) / d / 2;
    a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k;
  }
}

function movePlayers(m, cmds, dt) {
  const frozen = m.hitStop > 0 ? m.stopId : null;
  for (const p of m.players) {
    if (p.id === frozen) continue; // 擊球定格：打的人停在空中
    const c = cmds[p.id];
    stepPlayer(p, c, dt, c.dive && p.onGround && live(m) ? diveTarget(p, m.ball) : null);
    if (p.concussed || p.fumbled) { knockDown(p); m.events.push({ type: 'concussed', playerId: p.id }); }
  }
  separate(m);
}

export function stepMatch(m, commands, dt = FIXED_DT) {
  m.time += dt;
  m.phaseTime += dt;
  const cmds = {};
  for (const p of m.players) cmds[p.id] = commands[p.id] ?? emptyCommand();

  if (m.phase === 'match-over') return;

  if (m.phase === 'pre-serve') {
    if (m.phaseTime >= PRE_SERVE) {
      setPhase(m, 'serving');
      m.events.push({ type: 'serve-ready', playerId: m.serverId });
    }
    return;
  }

  if (m.phase === 'serving') {
    movePlayers(m, cmds, dt);
    for (const p of m.players) if (cmds[p.id].shout) m.calls[p.id] = { shout: cmds[p.id].shout, time: m.time };
    holdServe(m, byId(m, m.serverId), cmds[m.serverId], dt);
    return;
  }

  if (m.phase === 'point-pause') {
    // 得分後還可以走動，球在地上彈
    for (const p of m.players) cmds[p.id] = { ...emptyCommand(), move: cmds[p.id].move, aim: cmds[p.id].aim };
    m.hitStop = 0;
    movePlayers(m, cmds, dt);
    if (bounceBall(m.ball, dt)) m.events.push({ type: 'barrier', pos: { ...m.ball.pos } });
    if (m.phaseTime >= (m.config.free ? 0.8 : POINT_PAUSE)) {
      if (m.winner !== null) { setPhase(m, 'match-over'); return; }
      if (m.config.free) { giveBall(m); return; }
      placeForServe(m);
      setPhase(m, 'pre-serve');
    }
    return;
  }

  // toss（發球拋出去、還沒打）與 rally
  if (m.config.free && cmds[m.serverId].call) { giveBall(m); return; }
  for (const p of m.players) prepare(p, cmds[p.id], dt, m);
  movePlayers(m, cmds, dt);
  tryKnockdowns(m);
  tryAirCrash(m);
  if (m.hitStop > 0) { // 強力擊球：球定格一下，打的人停在擊球的姿勢
    m.hitStop -= dt;
    byId(m, m.stopId).hitTime += dt;
    return;
  }

  if (m.phase === 'rally' && tryBlocks(m, cmds, dt)) return;
  const r = stepBall(m.ball, dt);
  if (r.hitNet) m.events.push({ type: 'net-touch', pos: { ...m.ball.pos } });
  if (m.phase === 'toss') {
    if (r.landed) { scorePoint(m, 1 - byId(m, m.serverId).team, 'serve-drop'); return; }
    tryContacts(m, cmds, dt);
    return;
  }
  if (r.under) { scorePoint(m, 1 - m.rally.lastTeam, 'under-net'); return; }
  if (r.crossedNet) {
    const { fault } = registerNetCross(m.rally, r.crossedNet.z, r.crossedNet.toTeam, m.court);
    if (fault) { scorePoint(m, 1 - m.rally.lastTeam, fault); return; }
  }
  if (r.landed) {
    const j = judgeLanding(m.rally, r.landed.x, r.landed.z, m.court);
    m.events.push({ type: 'landed', x: r.landed.x, z: r.landed.z, in: j.reason === 'in' });
    scorePoint(m, j.winner, j.reason);
    return;
  }
  tryContacts(m, cmds, dt);
}

/** 這一刻模擬要跑多快：強打得分後先放慢動作 */
export const pace = (m) => (m.phase === 'point-pause' && m.heavy && m.phaseTime < SLOW_SPAN ? SLOW_PACE : 1);

// 固定步長推進：每幀最多 5 步，避免卡頓後一次狂跑
export function advanceFixed(acc, frameDt, step) {
  acc += Math.min(frameDt, 0.25);
  let n = 0;
  while (acc >= FIXED_DT && n < 5) {
    step();
    acc -= FIXED_DT;
    n++;
  }
  if (acc >= FIXED_DT) acc %= FIXED_DT;
  return acc;
}
