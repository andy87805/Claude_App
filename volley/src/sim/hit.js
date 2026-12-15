// 觸球判定、時機評價、擊球軌跡
import {
  GRAVITY, BALL_RADIUS, NET_HEIGHT, REACH, SET_HEIGHT, HEAD_TOP, ARM_REACH_UP,
  RECEIVE_APEX, SET_APEX, SPIKE_SPEED, SERVE_SPEED, HIT_ERROR,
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

// 算出擊球後的球速
export function resolveHit(player, ball, kind, aim, quality, rng) {
  if (kind === 'block') {
    return { x: -Math.sign(ball.vel.x || -ball.pos.x) * 3, y: -2, z: ball.vel.z * 0.3 };
  }
  const err = (1 - quality) * (HIT_ERROR[kind] ?? 1);
  const ang = rng() * Math.PI * 2;
  const r = err * Math.sqrt(rng());
  const to = { x: aim.x + Math.cos(ang) * r, y: BALL_RADIUS, z: aim.z + Math.sin(ang) * r };
  const from = ball.pos;
  switch (kind) {
    case 'receive': return solveArc(from, to, RECEIVE_APEX);
    case 'set': return solveArc(from, to, SET_APEX);
    case 'spike': return driveOverNet(from, to, lerp(SPIKE_SPEED[0], SPIKE_SPEED[1], quality));
    case 'serve': return driveOverNet(from, to, lerp(SERVE_SPEED[0], SERVE_SPEED[1], quality));
    default: throw new Error('未知的觸球種類：' + kind);
  }
}
