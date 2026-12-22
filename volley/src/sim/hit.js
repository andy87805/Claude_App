// 觸球判定、時機評價、擊球軌跡
import {
  GRAVITY, BALL_RADIUS, NET_HEIGHT, REACH, SET_HEIGHT, HEAD_TOP, ARM_REACH_UP,
  RECEIVE_APEX, SET_APEX, SPIKE_SPEED, SERVE_SPEED, HIT_ERROR,
  COURT_HALF_WID, JUMP_SERVE_SWEET, JUMP_SERVE_WINDOW, JUMP_SERVE_ERROR,
} from './constants.js';
import { distXZ } from './vec.js';

// 判斷球員現在碰得到球的話，會是哪一種觸球
export function classifyContact(player, ball, isNearNet) {
  if (distXZ(player.pos, ball.pos) > REACH) return null;
  const head = player.pos.y + HEAD_TOP;
  const by = ball.pos.y;
  if (!player.onGround) {
    if (by > head + ARM_REACH_UP || by < head - 0.6) return null;
    if (isNearNet && by > NET_HEIGHT) return 'block';
    if (by >= head) return 'spike';
    return 'receive';
  }
  if (by > player.pos.y + HEAD_TOP + ARM_REACH_UP * 0.8) return null; // 站著搆不到
  if (by < 0.2) return null; // 已經快落地
  return by >= SET_HEIGHT ? 'set' : 'receive';
}

// 時機評價 0~1：位置越正、高度越接近理想越好
const IDEAL = { receive: 0.9, set: 2.2, block: 2.6 };
export function contactQuality(player, ball, kind) {
  const horiz = 1 - Math.min(1, distXZ(player.pos, ball.pos) / REACH);
  const ideal = kind === 'spike' ? player.pos.y + HEAD_TOP + 0.6 : IDEAL[kind] ?? 1;
  const vert = 1 - Math.min(1, Math.abs(ball.pos.y - ideal) / 1.0);
  return Math.max(0, Math.min(1, 0.5 * horiz + 0.5 * vert));
}

// 拋物線：給定最高點，求從 from 打到 to 的初速（不計空氣阻力）
export function solveArc(from, to, apexY) {
  const apex = apexY > from.y ? apexY : from.y + 0.5;
  const vy = Math.sqrt(2 * GRAVITY * (apex - from.y));
  const tUp = vy / GRAVITY;
  const tDown = Math.sqrt(Math.max(0, 2 * (apex - to.y) / GRAVITY));
  const t = tUp + tDown;
  return { x: (to.x - from.x) / t, y: vy, z: (to.z - from.z) / t };
}

// 直線強打：給定水平速度，補上重力
export function solveDrive(from, to, speed) {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  const t = Math.max(0.05, d / speed);
  return {
    x: (to.x - from.x) / t,
    y: (to.y - from.y) / t + 0.5 * GRAVITY * t,
    z: (to.z - from.z) / t,
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const NET_CLEARANCE = 0.3;

// 強打要過網：太低就放慢速度（弧度變高），還是不行就改成高弧線
function driveOverNet(from, to, speed) {
  if (Math.sign(from.x) === Math.sign(to.x)) return solveDrive(from, to, speed);
  for (let v = speed; v >= 5; v *= 0.95) {
    const vel = solveDrive(from, to, v);
    const t = -from.x / vel.x;
    if (from.y + vel.y * t - 0.5 * GRAVITY * t * t >= NET_HEIGHT + NET_CLEARANCE) return vel;
  }
  return solveArc(from, to, NET_HEIGHT + 1.5);
}

// 高弧線要過網：最高點不夠就往上加，直到過網點高於網子
export function solveArcOverNet(from, to, apexY) {
  let vel = solveArc(from, to, apexY);
  if (Math.sign(from.x) === Math.sign(to.x)) return vel;
  for (let apex = apexY; apex <= 12; apex += 0.5) {
    vel = solveArc(from, to, apex);
    const t = -from.x / vel.x;
    if (from.y + vel.y * t - 0.5 * GRAVITY * t * t >= NET_HEIGHT + NET_CLEARANCE) break;
  }
  return vel;
}

// 跳發的時機評價 0~1：放開的瞬間離甜蜜點越近越好
export function serveTiming(charge) {
  return Math.max(0, 1 - Math.abs(charge - JUMP_SERVE_SWEET) / JUMP_SERVE_WINDOW);
}

// 舉球吸附：瞄準點往最近隊友的攻擊位置靠，強度依難度與時機評價
const SET_SNAP = { easy: 0.95, normal: 0.75, hard: 0.5 };
export function attackSpot(mate) {
  const s = mate.team === 0 ? -1 : 1;
  const lim = COURT_HALF_WID - 0.8;
  return { x: s * 1.6, z: Math.max(-lim, Math.min(lim, mate.pos.z)) };
}
export function snapSetAim(setter, players, aim, quality, difficulty) {
  const s = setter.team === 0 ? -1 : 1;
  if (aim.x * s <= 0) return aim; // 瞄對面＝二次攻擊
  const spots = players.filter((p) => p.team === setter.team && p.id !== setter.id).map(attackSpot);
  if (!spots.length) return aim;
  const spot = spots.reduce((a, b) => (distXZ(a, aim) <= distXZ(b, aim) ? a : b));
  const k = (SET_SNAP[difficulty] ?? SET_SNAP.normal) * lerp(0.3, 1, quality);
  return { x: lerp(aim.x, spot.x, k), z: lerp(aim.z, spot.z, k) };
}

// 算出擊球後的球速。jumpServe：跳發，速度較快，但準度看時機
export function resolveHit(player, ball, kind, aim, quality, rng, { jumpServe = false } = {}) {
  if (kind === 'block') {
    // 一定往對方場地送（依攔網者的隊伍，不看球速方向）
    return { x: player.team === 0 ? 3 : -3, y: -2, z: ball.vel.z * 0.3 };
  }
  const err = jumpServe ? lerp(JUMP_SERVE_ERROR[1], JUMP_SERVE_ERROR[0], quality) : (1 - quality) * (HIT_ERROR[kind] ?? 1);
  const ang = rng() * Math.PI * 2;
  const r = err * Math.sqrt(rng());
  const to = { x: aim.x + Math.cos(ang) * r, y: BALL_RADIUS, z: aim.z + Math.sin(ang) * r };
  const from = ball.pos;
  switch (kind) {
    case 'receive': return solveArcOverNet(from, to, RECEIVE_APEX);
    case 'set': return solveArcOverNet(from, to, SET_APEX);
    case 'spike': return driveOverNet(from, to, lerp(SPIKE_SPEED[0], SPIKE_SPEED[1], quality));
    case 'serve': return driveOverNet(from, to, lerp(SERVE_SPEED[0], SERVE_SPEED[1], quality) * (jumpServe ? 1.2 : 1));
    default: throw new Error('未知的觸球種類：' + kind);
  }
}
