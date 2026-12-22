// 電腦球員：決定移動、擊球、瞄準
import { emptyCommand } from '../sim/player.js';
import { predictLanding, stepBall } from '../sim/ball.js';
import { classifyContact } from '../sim/hit.js';
import { homePosition, sideSign } from '../sim/match.js';
import { RUN_SPEED, DIVE_COST, COURT_HALF_LEN, COURT_HALF_WID, HEAD_TOP, FIXED_DT, JUMP_SPEED, GRAVITY } from '../sim/constants.js';
import { distXZ } from '../sim/vec.js';

export const DIFFICULTY = {
  // reflex：快球從身邊經過、不是自己負責時，反射去救的機率
  easy: { reaction: 0.45, aimError: 1.5, perfectChance: 0.15, reflex: 0.25 },
  normal: { reaction: 0.25, aimError: 0.8, perfectChance: 0.35, reflex: 0.45 },
  hard: { reaction: 0.12, aimError: 0.3, perfectChance: 0.6, reflex: 0.65 },
};

const SPIKE_CONTACT = 0.9 + HEAD_TOP + 0.5; // 起跳最高點時手碰球的高度
const JUMP_LEAD = 0.4; // 起跳到最高點的時間
const AIR_TIME = (2 * JUMP_SPEED) / GRAVITY; // 整段滯空時間

export function createBrain(playerId, difficulty) {
  return {
    id: playerId, level: DIFFICULTY[difficulty] ?? DIFFICULTY.normal,
    lastHitTime: -1, reactUntil: 0, offset: { x: 0, z: 0 },
    chargeGoal: 0.8, aim: null, aimKey: null,
  };
}

// 球往下穿過高度 h 的時刻與位置（不修改球）
function predictAtHeight(ball, h, maxT = 4) {
  const b = { pos: { ...ball.pos }, vel: { ...ball.vel } };
  for (let t = 0; t < maxT; t += FIXED_DT) {
    const prevY = b.pos.y;
    const r = stepBall(b, FIXED_DT);
    if (b.vel.y < 0 && prevY >= h && b.pos.y < h) return { x: b.pos.x, z: b.pos.z, t: t + FIXED_DT };
    if (r.landed) return { x: r.landed.x, z: r.landed.z, t: t + FIXED_DT };
  }
  return null;
}

const teamOf = (m, team) => m.players.filter((p) => p.team === team);

// 對方場上離對手遠的點（帶一點隨機，不會每次都打同一處），再加上隨難度的誤差。
// minDepth：離網至少多遠。從地面高弧線打過去時誤差大，瞄太淺會掛網
export function chooseAttackSpot(m, team, level, minDepth = 1.5) {
  const s = sideSign(1 - team);
  const opps = teamOf(m, 1 - team);
  let best = null;
  // 用整數索引走格點：浮點累加會讓 z = 3.4 那一排掉出迴圈，兩隊目標不對稱
  for (let i = 0; i <= 5; i++) {
    for (let j = 0; j <= 8; j++) {
      const p = { x: s * (minDepth + ((8 - minDepth) / 5) * i), z: -3.4 + 0.85 * j };
      const score = Math.min(...opps.map((o) => distXZ(o.pos, p))) + m.rng() * 1.5;
      if (!best || score > best.score) best = { ...p, score };
    }
  }
  const a = m.rng() * Math.PI * 2;
  const r = level.aimError * Math.sqrt(m.rng());
  return { x: best.x + Math.cos(a) * r, z: best.z + Math.sin(a) * r };
}

// 下一次觸球是本隊第幾觸、由誰負責
function nextTouch(m, team) {
  const r = m.rally;
  const touches = r.possession === team ? r.touches : 0;
  const last = r.possession === team ? r.lastToucherId : null;
  return { n: touches + 1, last };
}

function responsible(m, team, n, last, land) {
  const mates = teamOf(m, team).filter((p) => p.id !== last && p.state !== 'down');
  if (!mates.length) return null;
  const s = sideSign(team);
  const ref = n === 2 && m.size > 1 ? { x: s * 1.0, z: 0 } : land;
  return mates.reduce((a, b) => (distXZ(a.pos, ref) <= distXZ(b.pos, ref) ? a : b));
}

function moveToward(cmd, me, target, timeLeft) {
  const dx = target.x - me.pos.x, dz = target.z - me.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.12) return d;
  cmd.move = { x: dx / d, z: dz / d };
  if (d > 0.6 && (timeLeft === undefined || d / Math.max(0.05, timeLeft) > RUN_SPEED * 0.9) && me.stamina > 25) cmd.sprint = true;
  if (d < 0.6) cmd.move = { x: cmd.move.x * d / 0.6, z: cmd.move.z * d / 0.6 };
  return d;
}

export function brainCommand(brain, m) {
  const me = m.players.find((p) => p.id === brain.id);
  const cmd = emptyCommand();
  const s = sideSign(me.team);
  const level = brain.level;
  const home = homePosition(me.team, m.serveOrder[me.team].indexOf(me.id), m.size);
  cmd.aim = brain.aim ?? { x: -s * 5, z: 0 };

  if (m.phase === 'serving') {
    if (m.serverId === me.id) {
      if (m.phaseTime < FIXED_DT * 1.5) {
        brain.chargeGoal = 0.6 + 0.4 * m.rng();
        brain.aim = chooseAttackSpot(m, me.team, level, 4.5);
      }
      cmd.aim = brain.aim;
      cmd.hitHeld = me.serveCharge < brain.chargeGoal;
    } else {
      moveToward(cmd, me, home);
    }
    return cmd;
  }
  if (m.phase !== 'rally') return cmd;

  // 有人剛擊球：重新反應、重新決定站位誤差
  const latest = Math.max(...m.players.map((p) => p.hitTime));
  if (latest !== brain.lastHitTime) {
    brain.lastHitTime = latest;
    brain.reactUntil = m.time + level.reaction;
    const off = m.rng() < level.perfectChance ? 0 : 0.5 * m.rng();
    const a = m.rng() * Math.PI * 2;
    brain.offset = { x: Math.cos(a) * off, z: Math.sin(a) * off };
    brain.aimKey = null;
    brain.reflex = m.rng() < level.reflex;
  }

  const ball = m.ball;
  const land = predictLanding(ball);
  const ballSide = ball.pos.x < 0 ? 0 : 1;
  const comingToUs = (land && (land.x < 0 ? 0 : 1) === me.team) || ballSide === me.team;

  if (!comingToUs) {
    // 對方持球：網前的人準備攔網，其他人回站位
    const front = teamOf(m, me.team).reduce((a, b) => (Math.abs(a.pos.x) < Math.abs(b.pos.x) ? a : b));
    const attacker = teamOf(m, 1 - me.team).find((p) => !p.onGround && Math.abs(p.pos.x) < 3);
    if (m.size > 1 && front.id === me.id && attacker && Math.abs(ball.pos.x) < 3.5 && ball.pos.y > 2.4) {
      const spot = { x: s * 0.5, z: attacker.pos.z };
      const d = moveToward(cmd, me, spot);
      // 站穩在攔網位置、沒有往網衝的速度時才起跳
      const towardNet = me.vel.x * -s;
      if (me.onGround && d < 0.35 && towardNet < 0.8 && attacker.vel.y < 1.5) {
        cmd.jump = true;
        cmd.move = { x: 0, z: 0 };
      }
      if (!me.onGround) cmd.hit = true;
    } else {
      moveToward(cmd, me, home);
    }
    return cmd;
  }

  // 自己隊的發球還沒過網：不能碰，回站位等
  if (m.rally.serveInFlight && m.rally.lastTeam === me.team) {
    moveToward(cmd, me, home);
    return cmd;
  }

  const { n, last } = nextTouch(m, me.team);
  const who = responsible(m, me.team, n, last, land ?? ball.pos);
  if (!who || who.id !== me.id) {
    moveToward(cmd, me, n === 2 && m.size > 1 ? { x: s * 3.5, z: home.z } : home);
    // 反射救球：對方的快球剛好從身邊經過，搆得到就出手（傳向舉球位置）
    const fast = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z) > 10;
    if (n === 1 && fast && brain.reflex && ballSide === me.team && classifyContact(me, ball, false)) {
      cmd.hit = true;
      cmd.aim = { x: s * 1.0, z: 0 };
    }
    return cmd;
  }
  if (m.time < brain.reactUntil) return cmd;

  const finalTouch = m.size === 1 || n >= 3;
  // 瞄準：第一觸傳給舉球位置、第二觸舉到攻擊位置、最後一觸打到對面
  if (!brain.aimKey) {
    brain.aimKey = `${n}`;
    if (finalTouch) brain.aim = chooseAttackSpot(m, me.team, level, m.size === 1 ? 6 : 1.5);
    else if (n === 1) brain.aim = { x: s * 1.0, z: 0 };
    else {
      const hitter = teamOf(m, me.team).find((p) => p.id !== me.id) ?? me;
      brain.aim = { x: s * 1.6, z: Math.sign(hitter.pos.z || 1) * 1.8 };
    }
  }
  cmd.aim = brain.aim;

  const highBall = ball.pos.y > 2.6 || (land && Math.abs(land.x) < 4 && ball.vel.y > 0);
  let spikeIt = finalTouch && m.size > 1 && highBall && Math.abs(ball.pos.x) < 4.5;
  if (m.size === 1) {
    // 1v1 只有一次觸球：對方的高吊球落在前場時直接跳起來扣，不然回合永遠是互相高吊
    const high = predictAtHeight(ball, SPIKE_CONTACT);
    spikeIt = !!high && ball.pos.y > 2.2 && high.x * s > 0.6 && Math.abs(high.x) < 4 && (!me.onGround || high.t > 0.3);
    if (spikeIt && !brain.aimKey.endsWith('s')) {
      brain.aimKey += 's';
      brain.aim = chooseAttackSpot(m, me.team, level, 2.5);
      cmd.aim = brain.aim;
    }
  }
  const h = spikeIt ? SPIKE_CONTACT : n === 2 && m.size > 1 ? 2.1 : 0.9;
  const at = predictAtHeight(ball, h) ?? land ?? { x: ball.pos.x, z: ball.pos.z, t: 0.3 };
  // 站在擊球點稍後方（遠離網的一側），再加上站位誤差
  const target = { x: at.x + s * 0.25 + brain.offset.x * 0.4, z: at.z + brain.offset.z * 0.4 };
  // 不要貼網：扣球的人離網至少 1 公尺起跳，其他人至少 0.5 公尺
  const minGap = spikeIt ? 1.0 : 0.5;
  target.x = s < 0 ? Math.min(target.x, -minGap) : Math.max(target.x, minGap);
  const d = moveToward(cmd, me, target, at.t);
  // 助跑：快起跳時不衝刺，速度剛好在起跳時到達起跳點（空中會保持水平速度，衝太快會撞網）
  if (spikeIt && at.t < JUMP_LEAD + 0.25) {
    cmd.sprint = false;
    const k = Math.min(1, d / (RUN_SPEED * Math.max(0.15, at.t)));
    cmd.move = { x: cmd.move.x * k, z: cmd.move.z * k };
    // 往網的速度上限：整段滯空（約 0.86 秒）的位移要停在網前 0.45 公尺
    const maxToward = Math.max(0, (Math.abs(me.pos.x) - 0.45) / AIR_TIME) / RUN_SPEED;
    if (cmd.move.x * -s > maxToward) cmd.move = { x: -s * maxToward, z: cmd.move.z };
  }

  if (spikeIt && me.onGround && at.t <= JUMP_LEAD && d < 1.3) cmd.jump = true;
  if (!spikeIt && me.onGround && at.t < 0.3 && d > 1.3 && d < 3.2 && me.stamina >= DIVE_COST) cmd.dive = true;

  const nearNet = Math.abs(me.pos.x) < 1.0 && m.rally.possession !== me.team;
  // 要扣球的人在地上不出手（否則球一進手搆得到的範圍就變成「舉球」過網）；
  // 錯過起跳時機、球已經掉低了才補一下
  const holdForSpike = spikeIt && me.onGround && ball.pos.y > 1.9;
  if (!holdForSpike && classifyContact(me, ball, nearNet)) cmd.hit = true;
  return cmd;
}

export { COURT_HALF_LEN, COURT_HALF_WID };
