// 整場比賽：發球流程、擊球、得分、局與比賽，以固定步長推進
import { FIXED_DT, COURT_HALF_LEN, COURT_HALF_WID, RUN_SPEED, KNOCK_RADIUS } from './constants.js';
import { createRng } from './rng.js';
import { createBall, stepBall } from './ball.js';
import { createPlayer, stepPlayer, emptyCommand, knockDown } from './player.js';
import { classifyContact, contactQuality, resolveHit, serveTiming, snapSetAim } from './hit.js';
import { distXZ } from './vec.js';
import { createRally, registerTouch, registerNetCross, judgeLanding, createScore, awardPoint } from './rules.js';

const TEAM_SIZE = { '1v1': 1, '2v2': 2, '3v3': 3 };
const NUMBERS = [[7, 4, 12, 21, 5], [3, 8, 15]]; // 與 src/data/roster.js 一致
// 己方半場的基本站位（x 為離網距離，之後乘上所在側的正負號）
const HOMES = {
  1: [[4.5, 0]],
  2: [[2.5, -1.2], [6.0, 1.2]],
  3: [[2.0, 0], [6.0, -2.4], [6.0, 2.4]],
};
const HIT_BUFFER = 0.25;
const PRE_SERVE = 1.0;
const POINT_PAUSE = 2.0;
const SERVE_Z_LIMIT = COURT_HALF_WID - 0.2;

export const sideSign = (team) => (team === 0 ? -1 : 1);

export function homePosition(team, index, size) {
  const [d, z] = HOMES[size][index];
  return { x: sideSign(team) * d, y: 0, z: team === 0 ? z : -z };
}

export function createMatch(config) {
  const size = TEAM_SIZE[config.mode];
  const players = [];
  for (const team of [0, 1]) {
    // 真人選的球員排第一，其餘照名單遞補
    const pick = config.humanTeam === team ? config.character ?? 0 : 0;
    const numbers = [NUMBERS[team][pick], ...NUMBERS[team].filter((_, i) => i !== pick)];
    for (let i = 0; i < size; i++) {
      players.push(createPlayer({
        id: `t${team}p${i}`, team, number: numbers[i],
        isHuman: config.humanTeam === team && i === 0,
        pos: homePosition(team, i, size),
      }));
    }
  }
  const firstServe = config.firstServe ?? 0;
  const serveOrder = [0, 1].map((t) => players.filter((p) => p.team === t).map((p) => p.id));
  const serveIdx = [firstServe === 0 ? 0 : -1, firstServe === 1 ? 0 : -1];
  const m = {
    config, size, players,
    ball: createBall({ x: 0, y: 1, z: 0 }),
    rally: createRally(firstServe),
    score: createScore(config.format),
    servingTeam: firstServe, serveOrder, serveIdx,
    serverId: serveOrder[firstServe][0],
    humanId: players.find((p) => p.isHuman)?.id ?? null,
    phase: 'pre-serve', phaseTime: 0, time: 0,
    events: [], rng: createRng(config.seed),
    hitBuffer: {}, jumpServe: false, winner: null,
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
  m.hitBuffer = {}; // 上一球殘留的按鍵不能帶到下一球
  for (const p of m.players) {
    const i = m.serveOrder[p.team].indexOf(p.id);
    Object.assign(p.pos, homePosition(p.team, i, m.size));
    p.vel = { x: 0, y: 0, z: 0 };
    p.onGround = true; p.state = 'idle'; p.stateTime = 0; p.serveCharge = 0; p.knocked = false;
    p.facing = p.team === 0 ? 0 : Math.PI;
  }
  const s = byId(m, m.serverId);
  s.pos.x = sideSign(s.team) * (COURT_HALF_LEN + 0.6);
  s.pos.z = 0;
  s.state = 'serve';
  holdBall(m, s);
}

function holdBall(m, s) {
  m.ball.pos = { x: s.pos.x - sideSign(s.team) * 0.3, y: s.pos.y + 1.1, z: s.pos.z + 0.2 };
  m.ball.vel = { x: 0, y: 0, z: 0 };
}

function setPhase(m, phase) {
  m.phase = phase;
  m.phaseTime = 0;
}

function scorePoint(m, team, reason) {
  m.hitBuffer = {};
  m.events.push({ type: 'point', team, reason });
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

function serve(m, s, cmd) {
  const jump = m.jumpServe;
  m.ball.pos = { x: s.pos.x - sideSign(s.team) * 0.3, y: jump ? 3.0 : 2.4, z: s.pos.z };
  // 站立發球：蓄力就是力道；跳發：放開的時機決定準度與力道
  const quality = jump ? serveTiming(s.serveCharge) : s.serveCharge;
  m.ball.vel = resolveHit(s, m.ball, 'serve', cmd.aim, quality, m.rng, { jumpServe: jump });
  m.rally = createRally(s.team);
  registerTouch(m.rally, s, 'serve');
  s.hitKind = 'serve'; s.hitTime = m.time;
  s.state = 'idle';
  if (jump) { s.vel.y = 3.0; s.onGround = false; s.state = 'jump'; }
  m.events.push({ type: 'hit', playerId: s.id, kind: 'serve', quality, jump });
  s.serveCharge = 0;
  m.jumpServe = false;
  setPhase(m, 'rally');
}

function tryContacts(m, cmds) {
  const ball = m.ball;
  const ballSide = ball.pos.x < 0 ? 0 : 1;
  for (const p of m.players) {
    if (!(m.hitBuffer[p.id] > 0)) continue;
    if (p.state === 'down') continue;
    // 只有對方持球時，網前空中擊球才是攔網；己方持球就是扣球
    const nearNet = Math.abs(p.pos.x) < 1.0 && m.rally.possession !== p.team;
    const kind = classifyContact(p, ball, nearNet);
    if (!kind) continue;
    // 只能碰自己這一側的球；攔網則是對方持球、球在網附近
    if (kind === 'block') {
      if (m.rally.possession === p.team || Math.abs(ball.pos.x) > 1.0) continue;
    } else if (ballSide !== p.team) {
      continue;
    }
    const quality = contactQuality(p, ball, kind);
    const { fault } = registerTouch(m.rally, p, kind);
    m.hitBuffer[p.id] = 0;
    p.hitKind = kind; p.hitTime = m.time;
    m.events.push({ type: 'hit', playerId: p.id, kind, quality });
    if (fault) { scorePoint(m, 1 - p.team, fault); return; }
    let aim = cmds[p.id].aim;
    if (kind === 'set') aim = snapSetAim(p, m.players, aim, quality, m.config.difficulty);
    ball.vel = resolveHit(p, ball, kind, aim, quality, m.rng);
    return; // 一步只處理一次觸球
  }
}

// 魚躍的人撞到站著的隊友，隊友會被撞倒
function tryKnockdowns(m) {
  for (const d of m.players) {
    if (d.state !== 'dive') continue;
    for (const p of m.players) {
      if (p === d || p.team !== d.team || !p.onGround || p.state === 'dive' || p.state === 'down') continue;
      if (distXZ(p.pos, d.pos) > KNOCK_RADIUS) continue;
      knockDown(p);
      m.events.push({ type: 'knockdown', playerId: p.id, byId: d.id });
    }
  }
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
    const s = byId(m, m.serverId);
    for (const p of m.players) if (p !== s) stepPlayer(p, cmds[p.id], dt);
    const c = cmds[s.id];
    // 發球前可以沿底線左右移動（不能往場內走）
    s.pos.z = Math.max(-SERVE_Z_LIMIT, Math.min(SERVE_Z_LIMIT, s.pos.z + c.move.z * RUN_SPEED * 0.6 * dt));
    if (c.hitHeld) {
      s.serveCharge = Math.min(1, s.serveCharge + dt);
      if (c.jump) m.jumpServe = true;
    } else if (s.serveCharge > 0) {
      serve(m, s, c);
      return;
    }
    holdBall(m, s);
    return;
  }

  if (m.phase === 'point-pause') {
    for (const p of m.players) stepPlayer(p, emptyCommand(), dt);
    if (m.phaseTime >= POINT_PAUSE) {
      if (m.winner !== null) { setPhase(m, 'match-over'); return; }
      placeForServe(m);
      setPhase(m, 'pre-serve');
    }
    return;
  }

  // rally
  for (const p of m.players) {
    const c = cmds[p.id];
    if (c.hit) m.hitBuffer[p.id] = HIT_BUFFER;
    else if (m.hitBuffer[p.id] > 0) m.hitBuffer[p.id] -= dt;
    stepPlayer(p, c, dt);
    // 觸網：在空中往網的方向衝、撞上網子（stepPlayer 在夾住位置時回報）
    if (p.netTouch) {
      scorePoint(m, 1 - p.team, 'net');
      return;
    }
  }

  tryKnockdowns(m);

  const r = stepBall(m.ball, dt);
  if (r.hitNet) m.events.push({ type: 'net-touch', pos: { ...m.ball.pos } });
  if (r.crossedNet) {
    const { fault } = registerNetCross(m.rally, r.crossedNet.z, r.crossedNet.toTeam);
    if (fault) { scorePoint(m, 1 - m.rally.lastTeam, fault); return; }
  }
  if (r.landed) {
    const j = judgeLanding(m.rally, r.landed.x, r.landed.z);
    scorePoint(m, j.winner, j.reason);
    return;
  }
  tryContacts(m, cmds);
}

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
