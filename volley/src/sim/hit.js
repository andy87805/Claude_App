// 擊球：碰不碰得到球、各種擊球的球路。球路完全由操作決定，沒有隨機誤差
import {
  GRAVITY, BALL_RADIUS, NET_HEIGHT, REACH, DIVE_LIE, DIVE_FALL, HEAD_TOP, FULL_COURT,
  RECEIVE_APEX, DIVE_APEX, SET_POINT, SET_TIME, HIT_SPEED, RUN_POWER, TOPSPIN_POWER, SPRINT_SPEED,
  FLOAT_SPEED, CURVE, CURVE_TIGHT, TOSS_SPEED, TOSS_RUN, TOSS_UP, SERVE_ZONE,
} from './constants.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const CLEAR = BALL_RADIUS + 0.08; // 球心過網時至少高出網子多少

/** 球心到身體的距離：腳上 0.2 到頭頂的直線；撲出去時再加上往前倒平的身體，所以正前方碰得比較遠 */
export function bodyDistance(player, pos) {
  const lo = player.pos.y + 0.2, hi = player.pos.y + HEAD_TOP;
  const up = pos.y > hi ? pos.y - hi : pos.y < lo ? lo - pos.y : 0;
  const upright = Math.hypot(pos.x - player.pos.x, up, pos.z - player.pos.z);
  if (player.state === 'dive') {
    const tilt = Math.min(1, player.stateTime / DIVE_FALL) * Math.PI / 2;
    const ax = Math.cos(player.facing) * Math.sin(tilt), ay = Math.cos(tilt), az = Math.sin(player.facing) * Math.sin(tilt);
    const dx = pos.x - player.pos.x, dy = pos.y - player.pos.y - DIVE_LIE, dz = pos.z - player.pos.z;
    const a = Math.min(HEAD_TOP, Math.max(0, dx * ax + dy * ay + dz * az));
    return Math.min(upright, Math.hypot(dx - a * ax, dy - a * ay, dz - a * az));
  }
  return upright;
}
export const inReach = (player, pos) => bodyDistance(player, pos) <= REACH;

/** 下一步球就會離開可觸範圍（或太低）：再不出手就來不及 */
export function aboutToLeave(player, ball, dt) {
  const p = ball.pos, v = ball.vel;
  const next = { x: p.x + (v.x - player.vel.x) * dt * 2, y: p.y + (v.y - player.vel.y) * dt * 2, z: p.z + (v.z - player.vel.z) * dt * 2 };
  return !inReach(player, next) || (v.y < 0 && next.y < player.pos.y + 0.35);
}

// 觸球評價 0~1：只影響特效與聲音。扣球在頭頂前上方最好，接球在胸前最好
export function contactQuality(player, ball, kind) {
  const ideal = player.pos.y + (kind === 'receive' ? 1.0 : 1.75);
  const horiz = Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);
  return clamp(1.15 - 0.45 * horiz - 0.55 * Math.abs(ball.pos.y - ideal), 0, 1);
}

// 拋物線：給定最高點，求從 from 打到 to 的初速
export function solveArc(from, to, apexY) {
  const apex = apexY > from.y ? apexY : from.y + 0.5;
  const vy = Math.sqrt(2 * GRAVITY * (apex - from.y));
  const t = vy / GRAVITY + Math.sqrt(Math.max(0, 2 * (apex - to.y) / GRAVITY));
  return { x: (to.x - from.x) / t, y: vy, z: (to.z - from.z) / t };
}

// 直線強打：給定水平速度，補上重力
export function solveDrive(from, to, speed) {
  const t = Math.max(0.05, Math.hypot(to.x - from.x, to.z - from.z) / speed);
  return { x: (to.x - from.x) / t, y: (to.y - from.y) / t + 0.5 * GRAVITY * t, z: (to.z - from.z) / t };
}

/** 球通過網子上方時的高度；不過網回傳 Infinity */
export function heightAtNet(from, vel) {
  const t = -from.x / vel.x;
  return t > 0 && Number.isFinite(t) ? from.y + vel.y * t - 0.5 * GRAVITY * t * t : Infinity;
}

// 強打要過網：越貼網、瞄得越近就得打越慢。所以離網越遠、瞄越深，球越快
export function driveOverNet(from, to, speed, clear = CLEAR) {
  if (Math.sign(from.x) === Math.sign(to.x)) return solveDrive(from, to, speed);
  for (let v = speed; v >= 3.5; v *= 0.97) {
    const vel = solveDrive(from, to, v);
    if (heightAtNet(from, vel) >= NET_HEIGHT + clear) return vel;
  }
  return solveArcOverNet(from, to, NET_HEIGHT + 0.8);
}

// 高弧線要過網：最高點不夠就往上加，直到過網點高於網子
export function solveArcOverNet(from, to, apexY) {
  let vel = solveArc(from, to, apexY);
  if (Math.sign(from.x) === Math.sign(to.x)) return vel;
  for (let apex = apexY; apex <= 12; apex += 0.25) {
    vel = solveArc(from, to, apex);
    if (heightAtNet(from, vel) >= NET_HEIGHT + CLEAR) break;
  }
  return vel;
}

const ground = (aim) => ({ x: aim.x, y: BALL_RADIUS, z: aim.z });

/** 接球：高高送到游標的位置。瞄對面會再高一點；魚躍的弧線比較低 */
export function receiveVelocity(from, aim, dive = false) {
  const over = Math.sign(aim.x) !== Math.sign(from.x);
  return solveArcOverNet(from, ground(aim), over ? RECEIVE_APEX + 0.6 : dive ? DIVE_APEX : RECEIVE_APEX);
}

/** 舉球飛到目標上空要幾秒：量表越滿越快。瞄自己腳邊時反過來，越滿越高 */
export function setTime(level, dist) {
  if (dist < 1) return SET_TIME + level * 1.1;
  return SET_TIME * 0.25 ** level;
}

/** 舉球：T 秒後到游標上空 SET_POINT 的高度 */
export function setVelocity(from, aim, level) {
  const over = Math.sign(aim.x) !== Math.sign(from.x);
  let t = setTime(level, Math.hypot(aim.x - from.x, aim.z - from.z));
  for (; ; t += 0.03) {
    const v = { x: (aim.x - from.x) / t, y: (SET_POINT - from.y) / t + 0.5 * GRAVITY * t, z: (aim.z - from.z) / t };
    if (!over || heightAtNet(from, v) >= NET_HEIGHT + CLEAR || t > 3) return v;
  }
}

/** 二次進攻：貼著網帶快速點過去 */
export function dumpVelocity(from, aim, level) {
  const s = Math.sign(from.x) || 1;
  const to = { x: aim.x * s < 0 ? aim.x : -s * 2.5, z: aim.z };
  return driveOverNet(from, ground(to), lerp(6, 11, level));
}

/** 操作的方向（移動鍵）換成相對球路的前後與左右 */
export function tiltOf(move, from, aim) {
  const l = Math.hypot(aim.x - from.x, aim.z - from.z) || 1;
  const dx = (aim.x - from.x) / l, dz = (aim.z - from.z) / l;
  const f = move.x * dx + move.z * dz, r = -move.x * dz + move.z * dx;
  return { forward: Math.abs(f) > 0.38 ? Math.sign(f) : 0, right: Math.abs(r) > 0.38 ? Math.sign(r) : 0, dx, dz };
}

/**
 * 扣球與跳發。charge 蓄力 0~1、run 往擊球方向的助跑速度、move 出手時按著的方向
 * 前壓＝更低更快、後拉＝發球變飄球（扣球沒有差別）、左右＝彎球
 * @returns {{vel, spin, wobble, power}} power 0~1：給特效與定格用
 */
export function attackHit(from, aim, { charge, run = 0, move = { x: 0, z: 0 }, serve = false, phase = 0 }) {
  const tilt = tiltOf(move, from, aim);
  const to = ground(aim);
  const side = { x: -tilt.dz, z: tilt.dx };
  if (serve && tilt.forward < 0) {
    return { vel: driveOverNet(from, to, lerp(FLOAT_SPEED[0], FLOAT_SPEED[1], charge)), spin: null, wobble: { ...side, phase, t: 0 }, power: charge * 0.6 };
  }
  let speed = lerp(HIT_SPEED[0], HIT_SPEED[1], charge) * (1 + RUN_POWER * clamp(run / SPRINT_SPEED, 0, 1));
  if (tilt.forward > 0) speed *= TOPSPIN_POWER;
  const vel = driveOverNet(from, to, speed, tilt.forward > 0 ? BALL_RADIUS + 0.03 : CLEAR);
  const a = tilt.forward > 0 ? CURVE_TIGHT : CURVE;
  const spin = tilt.right && charge > 0.2 ? { x: side.x * tilt.right * a, z: side.z * tilt.right * a } : null;
  return { vel, spin, wobble: null, power: clamp((Math.hypot(vel.x, vel.z) - 9) / 15, 0, 1) };
}

/** 不跳的低手發球：高弧線送過去 */
export const underhandServe = (from, aim) => solveArcOverNet(from, ground(aim), 4.2);

/** 發球前拋球：蓄越久越高越遠，朝游標的方向，但不會超過游標；輕按只往上拋，站在原地就能低手發球 */
export function tossVelocity(from, aim, charge) {
  const vy = lerp(TOSS_SPEED[0], TOSS_SPEED[1], charge);
  const dx = aim.x - from.x, dz = aim.z - from.z, d = Math.hypot(dx, dz) || 1;
  const t = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(0, from.y - BALL_RADIUS))) / GRAVITY; // 落地的時間
  const run = Math.min(d / t, (TOSS_RUN * Math.max(0, charge - TOSS_UP)) / (1 - TOSS_UP));
  return { x: (dx / d) * run, y: vy, z: (dz / d) * run };
}

/** 發球區：底線後面 */
export const inServeZone = ({ pos }, court = FULL_COURT) => Math.abs(pos.x) >= court.len && Math.abs(pos.x) <= court.len + SERVE_ZONE.x && Math.abs(pos.z) <= court.wid + SERVE_ZONE.side;

/**
 * 攔網結果。offset 球離雙手中心多遠（0~1）、aligned 雙手朝向與來球的吻合度（0~1）、fresh 舉手的時機（0~1）
 * @returns {{vel, result: 'stuff'|'touch'|'break', quality}}
 */
export function blockHit(ball, team, aim, { offset, aligned, fresh }) {
  const s = team === 0 ? 1 : -1; // 往對方的方向
  const v = ball.vel, sp = Math.hypot(v.x, v.y, v.z);
  const quality = clamp(0.4 * (1 - offset) + 0.35 * aligned + 0.25 * fresh, 0, 1);
  if (quality >= 0.55) {
    // 正面攔死：往對方場地壓下去，游標可以微調方向
    const out = Math.max(4.5, sp * 0.55);
    const dz = clamp((aim.z - ball.pos.z) / 6, -0.8, 0.8);
    return { result: 'stuff', quality, vel: { x: s * out * Math.cos(dz), y: Math.min(-1.2, -ball.pos.y * 0.9), z: out * Math.sin(dz) } };
  }
  if (sp > 17 && quality < 0.35) return { result: 'break', quality, vel: { x: v.x * 0.6, y: v.y * 0.4 + 1, z: v.z * 0.6 } };
  return { result: 'touch', quality, vel: { x: v.x * 0.2, y: 4.6, z: v.z * 0.35 } }; // 擦手減速往上彈，隊友可以再接
}
