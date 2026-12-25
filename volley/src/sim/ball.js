// 球的物理：重力、旋轉（彎球與飄球）、網子、落地
import {
  GRAVITY, BALL_RADIUS, NET_BOUNCE, NET_HEIGHT, NET_BOTTOM, TAPE, TAPE_ROLL, FLOOR_BOUNCE, FULL_COURT, FLOAT_WOBBLE, FLOAT_PERIOD, ARENA, ARENA_BOUNCE,
} from './constants.js';
import { clone } from './vec.js';

/** spin：{x, z} 固定的側向加速度（彎球）；wobble：{x, z, phase, t} 左右晃（飄球）。碰到任何東西就清掉；court：在哪個場地上（網子有多寬） */
export function createBall(pos, court = FULL_COURT) {
  return { pos: clone(pos), vel: { x: 0, y: 0, z: 0 }, spin: null, wobble: null, court };
}

export const copyBall = (b) => ({ pos: clone(b.pos), vel: clone(b.vel), spin: b.spin, wobble: b.wobble && { ...b.wobble }, court: b.court });

// 壓線算界內
export function isIn(x, z, court = FULL_COURT) {
  return Math.abs(x) <= court.len + BALL_RADIUS && Math.abs(z) <= court.wid + BALL_RADIUS;
}

// 前進一步（就地修改 ball）。回傳這一步發生的事。
export function stepBall(ball, dt) {
  const result = { crossedNet: null, hitNet: false, under: false, landed: null };
  const { pos, vel } = ball;
  const prev = clone(pos);

  if (ball.spin) { vel.x += ball.spin.x * dt; vel.z += ball.spin.z * dt; }
  if (ball.wobble) {
    // 直接晃位置，不改速度：左右飄但不會越飄越遠
    const w = ball.wobble, at = (t) => FLOAT_WOBBLE * Math.sin((t / FLOAT_PERIOD) * Math.PI * 2 + w.phase);
    const d = at(w.t + dt) - at(w.t);
    w.t += dt;
    pos.x += w.x * d; pos.z += w.z * d;
  }
  // 位置用平均速度，任何步長都是同一條拋物線
  pos.x += vel.x * dt; pos.y += vel.y * dt - 0.5 * GRAVITY * dt * dt; pos.z += vel.z * dt;
  vel.y -= GRAVITY * dt;

  // 用這一步前後的位置判斷有沒有穿過 x = 0，避免高速球穿網
  if (prev.x !== 0 && Math.sign(prev.x) !== Math.sign(pos.x) && pos.x !== 0) {
    const f = prev.x / (prev.x - pos.x);
    const y = prev.y + (pos.y - prev.y) * f;
    const z = prev.z + (pos.z - prev.z) * f;
    const side = Math.sign(prev.x);
    if (Math.abs(z) > ball.court.wid || y - BALL_RADIUS * 0.8 >= NET_HEIGHT) {
      result.crossedNet = { z, toTeam: pos.x > 0 ? 1 : 0 };
    } else if (y + BALL_RADIUS < NET_BOTTOM) {
      result.under = true;
    } else {
      result.hitNet = true;
      ball.spin = ball.wobble = null;
      if (y >= NET_HEIGHT - TAPE * 0.2) {
        // 擦到網帶上緣：幾乎停住，再掉到網子另一邊
        vel.x *= TAPE_ROLL.through; vel.z *= TAPE_ROLL.along; vel.y = TAPE_ROLL.up;
        pos.y = Math.max(pos.y, NET_HEIGHT + BALL_RADIUS * 0.8);
        result.crossedNet = { z, toTeam: pos.x > 0 ? 1 : 0 };
      } else {
        pos.x = side * BALL_RADIUS;
        vel.x *= -NET_BOUNCE.back;
        vel.z *= NET_BOUNCE.along;
        vel.y = Math.abs(vel.y) * NET_BOUNCE.up;
      }
    }
  }

  if (pos.y <= BALL_RADIUS) {
    // 落地點用內插求得，讓預測與實際一致
    const f = Math.max(0, Math.min(1, (prev.y - BALL_RADIUS) / (prev.y - pos.y || 1)));
    const x = prev.x + (pos.x - prev.x) * f;
    const z = prev.z + (pos.z - prev.z) * f;
    pos.y = BALL_RADIUS;
    result.landed = { x, z };
  }
  return result;
}

const WALLS = [[1, 0, ARENA.x], [0, 1, ARENA.z], [ARENA.nx, ARENA.nz, ARENA.n]];
/** 離最近那一面護罩多遠，負的在裡面 */
export const outside = (pos) => Math.max(...WALLS.map(([nx, nz, d]) => Math.abs(pos.x) * nx + Math.abs(pos.z) * nz - d));

/** 得分之後：球在地上彈幾下、慢慢停，飛太遠會撞到外圍的護罩。@returns 有沒有撞到護罩 */
export function bounceBall(ball, dt) {
  const { landed } = stepBall(ball, dt), { pos, vel } = ball;
  const sx = Math.sign(pos.x) || 1, sz = Math.sign(pos.z) || 1;
  let wall = false;
  for (const [ax, az, d] of WALLS) {
    const nx = ax * sx, nz = az * sz, over = pos.x * nx + pos.z * nz - d, out = vel.x * nx + vel.z * nz;
    if (over <= 0 || out <= 0) continue;
    vel.x -= (1 + ARENA_BOUNCE) * out * nx; vel.z -= (1 + ARENA_BOUNCE) * out * nz;
    pos.x -= over * nx; pos.z -= over * nz;
    wall = true;
  }
  if (wall) ball.spin = ball.wobble = null;
  if (!landed) return wall;
  ball.spin = ball.wobble = null;
  const v = ball.vel;
  v.y = Math.abs(v.y) > 0.7 ? -v.y * FLOOR_BOUNCE : 0;
  v.x *= 0.8; v.z *= 0.8;
  return wall;
}

// 預測落點（不修改 ball）
export function predictLanding(ball, maxT = 6, dt = 1 / 60) {
  const b = copyBall(ball);
  for (let t = 0; t < maxT; t += dt) {
    const r = stepBall(b, dt);
    if (r.landed) return { x: r.landed.x, z: r.landed.z, t: t + dt };
  }
  return null;
}
