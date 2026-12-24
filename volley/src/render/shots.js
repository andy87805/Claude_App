// 比賽視角的計算（純函式，不需要 three）
export const CAMERA_MODES = ['dynamic', 'action', 'broadcast', 'static'];
export const CAMERA_NAMES = { dynamic: '動態', action: '近身', broadcast: '轉播', static: '固定' };

// 動態視角的數值是從遊玩影片用球場線反推的
export const FOV = 62, BACK = 6.2, HEIGHT = 3.6, SERVE_HEIGHT = 5.7, JUMP_RISE = 1.5;
const EXTRA_PITCH = 0.061, MAX_YAW = 0.122; // 約 3.5°、7°
const HEAD = 0.95; // 角色身體中上段的高度
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * 比賽視角
 * @param ctx {target 球員位置, team, ball, serving 自己正在拿球或拋球, zoom 1 為預設, turn {x, y} 滑鼠在畫面上的位置 -1~1}
 */
export function matchShot(mode, { target, team, ball, serving = false, zoom = 1, turn = { x: 0, y: 0 } }) {
  const s = team === 0 ? -1 : 1; // 所在側；網在 x = 0
  if (mode === 'action') {
    // 貼在角色背後，滑鼠左右轉向
    const yaw = turn.x * 0.95, d = 3.6 * zoom, dir = -s;
    const fx = Math.cos(yaw) * dir, fz = Math.sin(yaw) * dir;
    const pos = { x: target.x - fx * d, y: target.y + 1.5 + 0.7 * zoom, z: target.z - fz * d };
    return { pos, look: { x: target.x + fx * 4, y: target.y + 0.75 + turn.y * 1.4, z: target.z + fz * 4 }, fov: 70 };
  }
  if (mode === 'broadcast') {
    const x = clamp(ball.x, -8, 8) * 0.35;
    return { pos: { x, y: 4.6 * zoom, z: 10.8 * Math.min(1.1, zoom) }, look: { x, y: 0.9, z: -0.4 }, fov: 58 };
  }
  if (mode === 'static') return { pos: { x: s * (14.2 + (zoom - 1) * 4), y: 6 * zoom, z: 0 }, look: { x: -s * 0.6, y: 0.4, z: 0 }, fov: FOV };

  // 動態：正後方，看著「自己、球、球場中央」的平均點，再往下壓一點
  const pos = {
    x: clamp(target.x + s * BACK * zoom, -17, 17),
    y: (serving ? SERVE_HEIGHT : HEIGHT) * lerp(1, zoom, 0.8) + Math.max(0, target.y) * JUMP_RISE,
    z: target.z,
  };
  const at = { x: (target.x + ball.x) / 3, y: (target.y + HEAD + ball.y + 0.5) / 3, z: (target.z + ball.z) / 3 };
  const fwd = Math.max(1, (at.x - pos.x) * -s);
  const yaw = clamp(Math.atan2(at.z - pos.z, fwd), -MAX_YAW, MAX_YAW);
  const pitch = Math.atan2(at.y - pos.y, fwd) - EXTRA_PITCH;
  const D = 8;
  return { pos, look: { x: pos.x - s * D * Math.cos(yaw), y: pos.y + D * Math.tan(pitch), z: pos.z + D * Math.sin(yaw) }, fov: FOV };
}
