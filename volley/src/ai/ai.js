// 電腦球員：決定移動、擊球、瞄準。跟真人一樣只送操作，沒有特權
import { emptyCommand, jumpSpeed, diveSlide } from '../sim/player.js';
import { stepBall, copyBall } from '../sim/ball.js';
import { inReach, aboutToLeave, attackHit } from '../sim/hit.js';
import { homePosition, sideSign, diveTarget } from '../sim/match.js';
import {
  RUN_SPEED, SPRINT_SPEED, DIVE_COST, DIVE_TIME, DIVE_NET, FIXED_DT, JUMP_HEIGHT, PLAYER_GRAVITY, JUMP_CHARGE_TIME, JUMP_FULL_TIME, BAM_WINDOW, BAM_STAMINA, HIT_CHARGE_TIME, SET_TIME, SERVE_SPOT,
} from '../sim/constants.js';
import { distXZ } from '../sim/vec.js';

export const DIFFICULTY = {
  // reaction 反應時間、aimError 瞄準誤差（最大場地的值，跟著場地縮）、perfectChance 站位剛好的機率、power 扣球蓄力、bam 跳出 BAM 的機率、soloServe 一對一時發球收多少力（一個人守全場，用力發幾乎都直接得分）、trick 用前壓或彎球的機率、jumpServe 跳發的機率、dive 跑不到時會去撲的機率（撲救很有力，太常撲來回會長到不合理）
  easy: { reaction: 0.52, aimError: 1.5, perfectChance: 0.15, power: 0.45, bam: 0, trick: 0, jumpServe: 0.2, block: 0.3, dive: 0.3, soloServe: 0.2 },
  normal: { reaction: 0.4, aimError: 0.8, perfectChance: 0.35, power: 0.7, bam: 0.08, trick: 0.25, jumpServe: 0.7, block: 0.65, dive: 0.3, soloServe: 0.2 },
  hard: { reaction: 0.37, aimError: 0.3, perfectChance: 0.6, power: 0.95, bam: 0.25, trick: 0.5, jumpServe: 1, block: 0.95, dive: 0.15, soloServe: 0 },
};

const V0 = jumpSpeed(JUMP_HEIGHT[1]);
const LEAD = 0.48; // 起跳後多久打到球
const FEET = V0 * LEAD - 0.5 * PLAYER_GRAVITY * LEAD * LEAD; // 那時腳離地多高
const SPIKE_CONTACT = FEET + 1.6; // 扣球碰球的高度
const AIR_AFTER = (2 * V0) / PLAYER_GRAVITY - LEAD; // 打完還會在空中飄多久
const BAM_HOLD = JUMP_CHARGE_TIME + JUMP_FULL_TIME + BAM_WINDOW * 0.5; // 要 BAM 得按住這麼久
const HIT_ABOVE = 1.85; // 球在腳上方這麼高時出手
const RECEIVE_TOP = 1.35, SET_HEIGHT = 1.75;

export function createBrain(playerId, difficulty) {
  return {
    id: playerId, level: DIFFICULTY[difficulty] ?? DIFFICULTY.normal,
    touchNo: -1, reactUntil: 0, offset: { x: 0, z: 0 },
    chargeGoal: 0.8, aim: null, aimKey: null, jumpServe: true, bam: false, tilt: { x: 0, z: 0 }, setLevel: 0, willBlock: true, guessCross: true, willDive: true,
  };
}

// 球往下穿過高度 h 的時刻與位置（不修改球）
function predictAtHeight(ball, h, maxT = 4) {
  const b = copyBall(ball);
  for (let t = 0; t < maxT; t += FIXED_DT) {
    const prevY = b.pos.y;
    const r = stepBall(b, FIXED_DT);
    if (b.vel.y < 0 && prevY >= h && b.pos.y < h) return { x: b.pos.x, z: b.pos.z, t: t + FIXED_DT };
    if (r.landed) return { x: r.landed.x, z: r.landed.z, t: t + FIXED_DT };
  }
  return null;
}

/** 這一球打算舉給誰（舉球的人決定，要扣的隊友看得出來） */
const plans = new WeakMap();
const SET_FLIGHT = SET_TIME - 0.25; // 高舉從離手到扣球點

/** 球接下來會經過、地上的人接得到的位置（每一步只算一次，全隊共用） */
const paths = new WeakMap();
function lowPath(m) {
  const memo = paths.get(m);
  if (memo?.time === m.time) return memo;
  const b = copyBall(m.ball), low = [];
  let land = null;
  for (let t = FIXED_DT; t < 6 && !land; t += FIXED_DT) {
    const r = stepBall(b, FIXED_DT);
    if (r.landed) land = { ...r.landed, t };
    if ((b.pos.y < RECEIVE_TOP && b.pos.y > 0.4 && b.vel.y < 0) || r.landed) low.push({ x: b.pos.x, z: b.pos.z, t });
  }
  const out = { time: m.time, low, land };
  paths.set(m, out);
  return out;
}

/** 某人最好接的點：球路上離他最近、而且在自己這一側的位置 */
function intercept(m, p) {
  const s = sideSign(p.team);
  let best = null, dist = Infinity;
  for (const q of lowPath(m).low) {
    if (q.x * s < 0.2) continue;
    const d = distXZ(p.pos, q);
    if (d < dist) { best = q; dist = d; }
  }
  return best && { ...best, d: dist };
}

const teamOf = (m, team) => m.players.filter((p) => p.team === team);

/** 每次有新的球路就重擲：這次要不要 BAM、前壓或彎球 */
function rollStyle(brain, m, s) {
  const l = brain.level;
  const roll = m.rng() < l.bam;
  if (!brain.early) brain.bam = roll; // 已經提早蓄力的人不改主意
  const r = m.rng();
  brain.tilt = r < l.trick * 0.5 ? { x: -s, z: 0 } : r < l.trick ? { x: 0, z: 1 } : { x: 0, z: 0 };
  brain.charge = Math.min(1, Math.max(0, l.power + (m.rng() - 0.5) * 0.4));
  if (m.size === 1) brain.charge *= 0.6; // 一對一守的範圍大，全力扣會變成誰發球誰贏
  if (m.rng() < 0.12) brain.charge = 0; // 偶爾吊球
}

/** 空中的人還要幾秒，球才會落到他要打的高度 */
function untilHit(me, ball) {
  const b = copyBall(ball);
  let y = me.pos.y, v = me.vel.y, t = 0;
  while (t < 1 && b.pos.y > y + HIT_ABOVE) { stepBall(b, FIXED_DT); v -= PLAYER_GRAVITY * FIXED_DT; y += v * FIXED_DT; t += FIXED_DT; }
  return t;
}

/**
 * 助跑起跳打球（扣球與跳發共用）：在 at.t 秒後，讓身體剛好在 at 的位置、手在 SPIKE_CONTACT 的高度
 * 起跳後水平速度不變，所以從地上就照同一個速度跑過去
 */
function attack(brain, cmd, me, ball, at, s, dt, serving = false) {
  const hold = brain.bam && me.stamina >= BAM_STAMINA ? BAM_HOLD : JUMP_CHARGE_TIME * 0.95;
  if (me.onGround) {
    const dx = at.x - me.pos.x, dz = at.z - me.pos.z, d = Math.hypot(dx, dz);
    // 往網衝的速度上限：打完飄到落地前要停在網前
    const cap = Math.max(0.3, (Math.abs(at.x) - 0.45) / AIR_AFTER);
    const late = at.t <= LEAD + FIXED_DT * 1.5;
    const need = d / Math.max(0.1, at.t);
    if (need > 0.9 * Math.min(SPRINT_SPEED, 4.6) || at.t < LEAD + 0.5) {
      let vx = dx / Math.max(0.12, at.t), vz = dz / Math.max(0.12, at.t);
      if (vx * -s > cap) vx = -s * cap;
      const v = Math.hypot(vx, vz);
      cmd.sprint = v > RUN_SPEED;
      const top = cmd.sprint ? SPRINT_SPEED : RUN_SPEED, k = Math.min(1, v / top) / (v || 1);
      cmd.move = { x: vx * k, z: vz * k };
    } else if (!serving) {
      // 時間還夠：先退到後面，留出助跑距離
      const back = Math.min(2.2, cap * at.t);
      moveToward(cmd, me, { x: at.x + s * back, z: at.z });
    }
    cmd.jump = (me.jumpHold > 0 || at.t <= LEAD + hold) && !(late && d < 2.4);
    return;
  }
  // 空中：蓄力到球快到理想位置才放開
  const ready = inReach(me, ball.pos) && (ball.pos.y <= me.pos.y + HIT_ABOVE || aboutToLeave(me, ball, dt));
  cmd.move = { ...brain.tilt };
  if (brain.tilt.z && brain.aim) {
    // 彎球會偏：往落點外側彎（球路才不會繞出標誌桿），瞄準點先往內挪
    const side = Math.sign(brain.aim.z) || 1;
    cmd.move = { x: 0, z: side };
    const run = Math.hypot(me.vel.x, me.vel.z);
    let aim = brain.aim;
    for (let i = 0; i < 2; i++) {
      const { vel, spin } = attackHit(ball.pos, aim, { charge: me.spikeReady?.charge ?? me.hitCharge, run, move: cmd.move, serve: serving });
      const t = (brain.aim.x - ball.pos.x) / vel.x;
      aim = { x: brain.aim.x, z: brain.aim.z - (spin ? 0.5 * spin.z * t * t : 0) };
    }
    // 出手太輕時球在路上彎太久，瞄準點得挪到場外才彎得回來：改打直線
    const far = Math.abs(aim.z - brain.aim.z), curving = (me.spikeReady?.charge ?? me.hitCharge) > 0.2;
    if (curving && (far < 0.01 || far > 5)) cmd.move = { x: 0, z: 0 }; else cmd.aim = aim;
  }
  if (ready) {
    if (me.charging) cmd.hitHeld = false; else cmd.hit = true;
  } else {
    // 按住就會一直蓄：想打多大力，就算準離擊球還有多久才開始按
    cmd.hitHeld = me.charging || (brain.charge > 0 && untilHit(me, ball) <= brain.charge * HIT_CHARGE_TIME);
  }
}

// 對方場上離對手遠的點（帶一點隨機，不會每次都打同一處），再加上隨難度的誤差。
// minDepth：離網至少多遠（最大場地的值）。從地面高弧線打過去時誤差大，瞄太淺會掛網
export function chooseAttackSpot(m, team, level, minDepth = 1.5) {
  const s = sideSign(1 - team), { k } = m.court;
  const opps = teamOf(m, 1 - team);
  let best = null;
  // 用整數索引走格點：浮點累加會讓 z = 3.4 那一排掉出迴圈，兩隊目標不對稱
  for (let i = 0; i <= 5; i++) {
    for (let j = 0; j <= 8; j++) {
      const p = { x: s * k * (minDepth + ((8 - minDepth) / 5) * i), z: k * (-3.4 + 0.85 * j) };
      const score = Math.min(...opps.map((o) => distXZ(o.pos, p))) + m.rng() * k;
      if (!best || score > best.score) best = { ...p, score };
    }
  }
  const a = m.rng() * Math.PI * 2;
  const r = level.aimError * k * Math.sqrt(m.rng());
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
  // 有人喊「我來」就讓他；喊「交給你」就換別人
  const said = (p, n0) => m.calls[p.id]?.shout === n0 && m.time - m.calls[p.id].time < 2;
  const mine = mates.find((p) => said(p, 1));
  if (mine) return mine;
  if (mates.length > 1 && mates.some((p) => said(p, 2))) mates.splice(mates.findIndex((p) => said(p, 2)), 1);
  // 第二球由離網中央最近的人舉，其餘看誰離球路最近
  const front = { x: sideSign(team), z: 0 };
  const cost = (p) => (n === 2 && m.size > 1 ? distXZ(p.pos, front) : intercept(m, p)?.d ?? distXZ(p.pos, land));
  return mates.reduce((a, b) => (cost(a) <= cost(b) ? a : b));
}

function moveToward(cmd, me, target, timeLeft) {
  const dx = target.x - me.pos.x, dz = target.z - me.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.12) return d;
  cmd.move = { x: dx / d, z: dz / d };
  if (d > 0.5 && timeLeft !== undefined && d / Math.max(0.05, timeLeft) > RUN_SPEED * 0.85) cmd.sprint = true;
  if (d < 0.4) cmd.move = { x: cmd.move.x * d / 0.4, z: cmd.move.z * d / 0.4 };
  return d;
}

export function brainCommand(brain, m) {
  const me = m.players.find((p) => p.id === brain.id);
  const cmd = emptyCommand();
  const s = sideSign(me.team);
  const level = brain.level;
  const { k, len } = m.court;
  const home = homePosition(me.team, m.serveOrder[me.team].indexOf(me.id), m.size, m.court);
  cmd.aim = brain.aim ?? { x: -s * 5, z: 0 };
  // 對方發球：全隊退後排開等接
  const awaiting = m.phase === 'serving' || m.phase === 'toss' || (m.phase === 'rally' && m.rally.serveInFlight);
  if (awaiting && m.servingTeam !== me.team && m.size > 1) Object.assign(home, receivePosition(m, me, s));

  if (m.phase === 'serving' || m.phase === 'toss') {
    if (m.serverId !== me.id) { moveToward(cmd, me, home); return cmd; }
    if (m.phase === 'serving') {
      if (m.phaseTime < FIXED_DT * 1.5 || !brain.aim) {
        brain.jumpServe = m.rng() < level.jumpServe;
        brain.chargeGoal = brain.jumpServe ? 0.62 + 0.14 * m.rng() : 0.1;
        brain.aim = chooseAttackSpot(m, me.team, level, 4.5);
        brain.wait = 0.4 + 0.8 * m.rng();
        rollStyle(brain, m, s);
        brain.charge = 0.3 + 0.45 * level.power * m.rng(); // 發球不會每次都全力
        if (m.size === 1) brain.charge *= level.soloServe;
        if (level.trick > 0 && m.rng() < 0.2) brain.tilt = { x: s, z: 0 }; // 飄球
      }
      cmd.aim = brain.jumpServe ? brain.aim : { x: s * len, z: me.pos.z }; // 低手發球：往自己面前拋
      // 跳發站得比較後面，才有助跑的距離
      const d = moveToward(cmd, me, { x: s * (len + (brain.jumpServe ? 2 : SERVE_SPOT.back)), z: -s * SERVE_SPOT.side * k });
      cmd.hitHeld = d < 0.2 && m.phaseTime > brain.wait && me.serveCharge < brain.chargeGoal;
      return cmd;
    }
    cmd.aim = brain.aim;
    if (!brain.jumpServe) {
      const at = predictAtHeight(m.ball, 1.6);
      if (at) moveToward(cmd, me, { x: s * Math.max(len + 0.25, Math.abs(at.x)), z: at.z }, at.t);
      cmd.hitHeld = m.ball.vel.y < 0 && m.ball.pos.y < 1.9;
      return cmd;
    }
    const at = predictAtHeight(m.ball, SPIKE_CONTACT);
    if (at) attack(brain, cmd, me, m.ball, { ...at, x: at.x + s * 0.4 }, s, FIXED_DT, true);
    if (me.onGround && Math.abs(me.pos.x) < len + 0.12) {
      // 快踩到底線：已經蓄力就直接跳，不然先停住
      cmd.jump = false;
      if (me.jumpHold === 0) { cmd.move = { x: s * 0.3, z: 0 }; cmd.sprint = false; }
    }
    return cmd;
  }
  if (m.phase !== 'rally') { moveToward(cmd, me, home); return cmd; }

  // 有人剛擊球：重新反應、重新決定站位誤差
  if (m.touchNo !== brain.touchNo) {
    brain.touchNo = m.touchNo;
    brain.reactUntil = m.time + level.reaction;
    const off = m.rng() < level.perfectChance ? 0 : 0.45 * m.rng();
    const a = m.rng() * Math.PI * 2;
    brain.offset = { x: Math.cos(a) * off, z: Math.sin(a) * off };
    brain.aimKey = null;
    brain.willBlock = m.rng() < level.block * (m.size === 2 ? 0.28 : 0.7); // 兩個人時多半留在後面防守
    brain.guessCross = m.rng() < 0.7;
    brain.willDive = m.rng() < level.dive;
    rollStyle(brain, m, s);
  }

  const ball = m.ball;
  const { land } = lowPath(m);
  const ballSide = ball.pos.x < 0 ? 0 : 1;
  const comingToUs = (land && (land.x < 0 ? 0 : 1) === me.team) || ballSide === me.team;

  if (!comingToUs) {
    // 對方持球：網前的人準備攔網，其他人回站位
    const front = teamOf(m, me.team).reduce((a, b) => (Math.abs(a.pos.x) < Math.abs(b.pos.x) ? a : b));
    const opp = teamOf(m, 1 - me.team);
    const threat = m.size > 1 && front.id === me.id && brain.willBlock && m.rally.touches >= 2 && Math.abs(ball.pos.x) < 4.5 * k;
    if (!me.onGround) {
      brain.blocking = true;
      cmd.diveHeld = true;
      const by = opp.find((p) => !p.onGround) ?? { pos: ball.pos };
      cmd.aim = { x: by.pos.x, z: by.pos.z };
      return cmd;
    }
    if (threat && !m.rally.serveInFlight) {
      const attacker = opp.find((p) => !p.onGround && Math.abs(p.pos.x) < 4 * k);
      const spot = { x: s * 0.4, z: 0 };
      // 猜對方打斜線還是直線，站在那條球路過網的位置
      const from = Math.max(-4 * k, Math.min(4 * k, ball.pos.z)), to = (brain.guessCross ? -1 : 1) * (Math.sign(from) || 1) * 2.8 * k;
      spot.z = from + (to - from) * 0.3;
      const d = moveToward(cmd, me, spot, 0.3);
      // 先把跳躍蓄好，對方跳起來快到最高點才放開
      // 蓄滿就夠了：太早按會剛好在發白光時放開，白白用光體力
      const at = predictAtHeight(ball, SPIKE_CONTACT);
      cmd.jump = d < 1.2 && (me.jumpHold > 0 || !at || at.t < 1.3) && !(attacker && d < 0.6 && attacker.vel.y < 4.1);
      return cmd;
    }
    moveToward(cmd, me, home);
    return cmd;
  }

  // 自己隊的發球還沒過網：不能碰，回站位等
  if (m.rally.serveInFlight && m.rally.lastTeam === me.team) {
    moveToward(cmd, me, home);
    return cmd;
  }

  // 跳起來攔網的人：手一直舉到落地
  if (!me.onGround && brain.blocking) {
    cmd.diveHeld = true;
    cmd.aim = { x: ball.pos.x, z: ball.pos.z };
    return cmd;
  }
  brain.blocking = false;

  const { n, last } = nextTouch(m, me.team);
  const who = responsible(m, me.team, n, last, land ?? ball.pos);
  if (!who || who.id !== me.id) {
    // 第二球時先退到助跑的位置，等舉球
    moveToward(cmd, me, n === 2 && m.size > 1 ? { x: s * 4 * k, z: home.z } : home);
    // 要扣的人在隊友舉球之前就先按著蓄力（蓄滿要 0.74 秒，等舉出來才按會來不及）：舉球還要幾秒＋球飛過來的時間
    if (n === 2 && m.size > 1 && plans.get(m)?.touchNo === m.touchNo && plans.get(m).id === me.id) {
      const up = predictAtHeight(ball, SET_HEIGHT), hold = brain.bam && me.stamina >= BAM_STAMINA ? BAM_HOLD : JUMP_CHARGE_TIME + 0.35;
      if (me.jumpHold > 0 || (up && up.t + SET_FLIGHT <= LEAD + hold)) { cmd.jump = true; brain.early = true; }
    } else if (me.jumpHold > 0) cmd.jump = cmd.strafe = true; // 不是舉給自己：取消
    return cmd;
  }
  if (m.time < brain.reactUntil) { cmd.jump = me.onGround && me.jumpHold > 0; return cmd; } // 已經在蓄力的手不會放開

  const finalTouch = m.size === 1 || n >= 3;
  if (me.jumpHold <= 0) brain.early = false;
  // 瞄準：第一觸傳給舉球位置、第二觸舉到攻擊位置、最後一觸打到對面
  if (!brain.aimKey) {
    brain.aimKey = `${n}`;
    // 接快球比較難控制
    const err = Math.min(1.6, level.aimError * 0.08 * Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z));
    const jitter = () => (m.rng() - 0.5) * 2 * err;
    if (finalTouch) brain.aim = chooseAttackSpot(m, me.team, level, m.size === 1 ? 5 : 2.5);
    else if (n === 1) brain.aim = { x: s * Math.max(0.6, 1.2 + jitter()), z: jitter() };
    else {
      const hitter = pickHitter(m, me);
      plans.set(m, { touchNo: m.touchNo, id: hitter.id });
      const shout = m.calls[hitter.id];
      const call = shout && m.time - shout.time < 4 ? shout.shout : 0; // 6 快球、7 舉高
      brain.setLevel = call === 6 ? 0.55 : call === 7 ? 0 : 0.12 * m.rng();
      const e = level.aimError * 0.35;
      brain.aim = { x: s * (1.7 + (m.rng() - 0.5) * e), z: Math.max(-3.4 * k, Math.min(3.4 * k, hitter.pos.z * 0.9 + (m.rng() - 0.5) * 2 * e)) };
    }
  }
  cmd.aim = brain.aim;

  if (!me.onGround) { attack(brain, cmd, me, ball, { t: 0 }, s, FIXED_DT); return cmd; }

  if (finalTouch) {
    const at = predictAtHeight(ball, SPIKE_CONTACT);
    const reachable = at && at.t > LEAD * 0.6 && ball.pos.y > SPIKE_CONTACT - 0.4
      && at.x * s > 0.5 && Math.abs(at.x) < 5.5 && distXZ(me.pos, at) < SPRINT_SPEED * at.t + 0.7;
    if (reachable) {
      const spot = { x: at.x + s * 0.3, z: at.z + brain.offset.z * 0.5, t: at.t };
      attack(brain, cmd, me, ball, spot, s, FIXED_DT);
      return cmd;
    }
  }

  const setIt = n === 2 && m.size > 1;
  const at = (setIt ? predictAtHeight(ball, SET_HEIGHT) : intercept(m, me)) ?? land ?? { x: ball.pos.x, z: ball.pos.z, t: 0.3 };
  const target = { x: at.x + s * 0.2 + brain.offset.x, z: at.z + brain.offset.z };
  target.x = s < 0 ? Math.min(target.x, -0.35) : Math.max(target.x, 0.35);
  const d = moveToward(cmd, me, target, at.t);
  if (setIt && d - 0.8 < RUN_SPEED * at.t) {
    // 舉球：先蓄到想要的速度，再放開排入，球到了自動出手
    if (!me.setQueue && at.t < 0.9) cmd.setHeld = !me.setting || me.setCharge < brain.setLevel;
    return cmd;
  }
  cmd.hitHeld = true;
  // 跑不到就魚躍
  const gap = d - 0.85 - SPRINT_SPEED * at.t;
  if (brain.willDive && gap > 0 && at.t < 0.35 && d < 3 && me.stamina >= DIVE_COST) {
    // 撲完會停在離網多遠：會撞網就不撲
    const to = diveTarget(me, ball) ?? at, toNet = (me.pos.x - to.x) * s / (distXZ(me.pos, to) || 1);
    cmd.dive = Math.abs(me.pos.x) - diveSlide(DIVE_TIME) * Math.max(0, toNet) > DIVE_NET + 0.1;
  }
  return cmd;
}

/** 接發球的站位：後場左右平均分開 */
function receivePosition(m, me, s) {
  const order = teamOf(m, me.team).map((p) => p.id);
  const { k } = m.court, gap = (m.size === 2 ? 4.2 : 2.9) * k;
  return { x: s * 6.2 * k, z: -s * (order.indexOf(me.id) - (m.size - 1) / 2) * gap };
}

/** 舉給誰：真人喊球優先，其次是離網前近、不是自己的人 */
function pickHitter(m, me) {
  const mates = teamOf(m, me.team).filter((p) => p.id !== me.id && p.state !== 'down');
  if (!mates.length) return me;
  const called = mates.find((p) => [3, 6, 7].includes(m.calls[p.id]?.shout) && m.time - m.calls[p.id].time < 4);
  return called ?? mates.reduce((a, b) => (Math.abs(b.pos.z) + m.rng() > Math.abs(a.pos.z) + m.rng() ? b : a));
}
