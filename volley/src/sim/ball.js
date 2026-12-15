// 球的物理：重力、空氣阻力、網子、落地
import { GRAVITY, BALL_RADIUS, AIR_DRAG, NET_BOUNCE, NET_HEIGHT, COURT_HALF_LEN, COURT_HALF_WID } from './constants.js';
import { clone } from './vec.js';

export function createBall(pos) {
  return { pos: clone(pos), vel: { x: 0, y: 0, z: 0 } };
}

// 壓線算界內
export function isIn(x, z) {
  return Math.abs(x) <= COURT_HALF_LEN + BALL_RADIUS && Math.abs(z) <= COURT_HALF_WID + BALL_RADIUS;
}

// 前進一步（就地修改 ball）。回傳這一步發生的事。
export function stepBall(ball, dt) {
  const result = { crossedNet: null, hitNet: false, landed: null };
  const { pos, vel } = ball;
  const prev = clone(pos);

  vel.y -= GRAVITY * dt;
  const drag = 1 - AIR_DRAG * dt;
  vel.x *= drag; vel.y *= drag; vel.z *= drag;
  pos.x += vel.x * dt; pos.y += vel.y * dt; pos.z += vel.z * dt;

  // 用這一步前後的位置判斷有沒有穿過 x = 0，避免高速球穿網
  if (prev.x !== 0 && Math.sign(prev.x) !== Math.sign(pos.x) && pos.x !== 0) {
    const f = prev.x / (prev.x - pos.x);
    const y = prev.y + (pos.y - prev.y) * f;
    const z = prev.z + (pos.z - prev.z) * f;
    if (Math.abs(z) <= COURT_HALF_WID && y - BALL_RADIUS < NET_HEIGHT) {
      // 撞網：拉回原來那一側並反彈
      result.hitNet = true;
      pos.x = Math.sign(prev.x) * BALL_RADIUS;
      vel.x *= -NET_BOUNCE;
    } else {
      result.crossedNet = { z, toTeam: pos.x > 0 ? 1 : 0 };
    }
  }

  if (pos.y <= BALL_RADIUS) {
    // 落地點用內插求得，讓預測與實際一致
    const f = (prev.y - BALL_RADIUS) / (prev.y - pos.y);
    const x = prev.x + (pos.x - prev.x) * f;
    const z = prev.z + (pos.z - prev.z) * f;
    pos.y = BALL_RADIUS;
    result.landed = { x, z };
  }
  return result;
}

// 預測落點（不修改 ball）
export function predictLanding(ball, maxT = 6, dt = 1 / 60) {
  const b = { pos: clone(ball.pos), vel: clone(ball.vel) };
  for (let t = 0; t < maxT; t += dt) {
    const r = stepBall(b, dt);
    if (r.landed) return { x: r.landed.x, z: r.landed.z, t: t + dt };
  }
  return null;
}
