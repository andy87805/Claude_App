// 球的物理：重力、旋轉（彎球與飄球）、網子、落地
import {
  GRAVITY, BALL_RADIUS, NET_BOUNCE, NET_HEIGHT, NET_BOTTOM, TAPE, FLOOR_BOUNCE, COURT_HALF_LEN, COURT_HALF_WID, FLOAT_WOBBLE, FLOAT_PERIOD, ARENA_RADIUS,
} from './constants.js';
import { clone } from './vec.js';

/** spin：{x, z} 固定的側向加速度（彎球）；wobble：{x, z, phase, t} 左右晃（飄球）。碰到任何東西就清掉 */
export function createBall(pos) {
  return { pos: clone(pos), vel: { x: 0, y: 0, z: 0 }, spin: null, wobble: null };
}

export const copyBall = (b) => ({ pos: clone(b.pos), vel: clone(b.vel), spin: b.spin, wobble: b.wobble && { ...b.wobble } });

// 壓線算界內
export function isIn(x, z) {
  return Math.abs(x) <= COURT_HALF_LEN + BALL_RADIUS && Math.abs(z) <= COURT_HALF_WID + BALL_RADIUS;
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
    if (Math.abs(z) > COURT_HALF_WID || y - BALL_RADIUS * 0.8 >= NET_HEIGHT) {
      result.crossedNet = { z, toTeam: pos.x > 0 ? 1 : 0 };
    } else if (y + BALL_RADIUS < NET_BOTTOM) {
      result.under = true;
    } else {
      result.hitNet = true;
      ball.spin = ball.wobble = null;
      if (y >= NET_HEIGHT - TAPE * 0.2) {
        // 擦到網帶上緣：球心高過網帶就滾過去
        vel.x *= 0.4; vel.z *= 0.6; vel.y = Math.max(1.1, -vel.y * 0.35);
        pos.y = Math.max(pos.y, NET_HEIGHT + BALL_RADIUS * 0.8);
        result.crossedNet = { z, toTeam: pos.x > 0 ? 1 : 0 };
      } else {
        const tape = y > NET_HEIGHT - TAPE - BALL_RADIUS;
        pos.x = side * BALL_RADIUS;
        vel.x *= tape ? -0.32 : -NET_BOUNCE;
        vel.z *= 0.5;
        vel.y = tape ? Math.max(vel.y, 0.6) : vel.y * 0.35;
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

/** 得分之後：球在地上彈幾下、慢慢停，飛太遠會撞到外圍的護罩。@returns 有沒有撞到護罩 */
export function bounceBall(ball, dt) {
  const { landed } = stepBall(ball, dt), { pos, vel } = ball;
  const r = Math.hypot(pos.x, pos.z), nx = pos.x / (r || 1), nz = pos.z / (r || 1), out = vel.x * nx + vel.z * nz;
  const wall = r > ARENA_RADIUS && out > 0;
  if (wall) {
    vel.x -= 1.5 * out * nx; vel.z -= 1.5 * out * nz;
    pos.x = nx * ARENA_RADIUS; pos.z = nz * ARENA_RADIUS;
    ball.spin = ball.wobble = null;
  }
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
