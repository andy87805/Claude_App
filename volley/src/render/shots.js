// 比賽視角的計算（純函式，不需要 three）
export const CAMERA_MODES = ['dynamic', 'action', 'broadcast', 'static'];
export const CAMERA_NAMES = { dynamic: '動態', action: '近身', broadcast: '轉播', static: '固定' };

// 動態視角的數值全部是量測：逐格用球場線反推鏡頭位置與方向，再跟球員、球的位置擬合
export const FOV = 62, BACK = 4.95, HEIGHT = 2.75;
const FAR = { from: 8, rate: 0.42, max: 3.4, lift: 0.6 }; // 球離自己超過 8，鏡頭就往後退、往上升
const PITCH = -0.317, PITCH_BALL = 0.231, YAW_BALL = 0.464; // 俯角與轉頭各跟著球的方向走一部分
const ACTION = { back: 2.83, height: 1.3, side: 0.45 };
const WAIT = { back: 4.64, height: 3.9, pitch: -0.36 }; // 對方拿著球準備發球
const SERVE = { back: 4.7, height: 5.0, pitch: -0.65, lift: 0.65 }; // 自己這隊發球：站到發球的人背後往下看，球拋高鏡頭跟著升
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 重擊時的鏡頭震動：只平移一點點、很快停下。每一種鏡頭每格都要呼叫 step，不然會一直震下去 */
export function createShake() {
  let k = 0, t = 0;
  return {
    hit(v) { k = Math.max(k, Math.min(1, v)); },
    stop() { k = 0; },
    /** @returns 這一格鏡頭要平移多少（公尺） */
    step(dt) {
      t += dt;
      k *= Math.exp(-dt * 11);
      if (k < 0.01) k = 0;
      return { x: Math.sin(t * 47) * k * 0.022, y: Math.sin(t * 61 + 1) * k * 0.026 };
    },
  };
}

/**
 * 比賽視角
 * @param ctx {target 球員位置（自己這隊發球時是發球的人）, team, ball, serving 自己這隊正在拿球或拋球, waiting 對方拿著球還沒拋, zoom 1 為預設, turn {x, y} 滑鼠在畫面上的位置 -1~1}
 */
export function matchShot(mode, { target, team, ball, serving = false, waiting = false, zoom = 1, turn = { x: 0, y: 0 } }) {
  const s = team === 0 ? -1 : 1; // 所在側；網在 x = 0
  // 這三種的位置是從原作四種鏡頭的畫面，用球場線與網子反推的
  if (mode === 'action') { // 右肩後方，滑鼠左右轉向
    const yaw = turn.x * 0.95, d = ACTION.back * zoom, dir = -s, side = ACTION.side;
    const fx = Math.cos(yaw) * dir, fz = Math.sin(yaw) * dir;
    const pos = { x: target.x - fx * d - fz * side, y: target.y + ACTION.height + 0.7 * (zoom - 1), z: target.z - fz * d + fx * side };
    return { pos, look: { x: pos.x + fx * 7.6, y: target.y + turn.y * 1.9, z: pos.z + fz * 7.6 }, fov: FOV };
  }
  if (mode === 'broadcast') return { pos: { x: 0, y: 5.55 * zoom, z: -0.47 + 7.23 * zoom }, look: { x: 0, y: 0, z: -0.47 }, fov: 84 };
  if (mode === 'static') return { pos: { x: s * (2.1 + 10.56 * zoom), y: 8.4 * zoom, z: 0 }, look: { x: s * 2.1, y: 0, z: 0 }, fov: FOV };

  // 動態：在球員正後方
  const rise = Math.max(0, target.y), tall = lerp(1, zoom, 0.8);
  let back = BACK, height = HEIGHT + rise, pitch, yaw = 0;
  if (serving) {
    ({ back, pitch } = SERVE);
    height = SERVE.height + Math.max(0, ball.y - 1) * SERVE.lift;
  } else if (waiting) ({ back, height, pitch } = WAIT);
  else {
    const far = Math.min(FAR.max, Math.max(0, Math.hypot(ball.x - target.x, ball.z - target.z) - FAR.from) * FAR.rate);
    back += far; height += far * FAR.lift;
  }
  const pos = { x: clamp(target.x + s * back * zoom, -18, 18), y: height * tall, z: target.z };
  const ahead = (ball.x - pos.x) * -s, side = ball.z - pos.z;
  if (!serving) yaw = YAW_BALL * Math.atan2(side, Math.max(1, ahead));
  pitch ??= PITCH + PITCH_BALL * Math.atan2(ball.y - pos.y, Math.max(1, Math.hypot(ahead, side)));
  const D = 8;
  return { pos, look: { x: pos.x - s * D * Math.cos(yaw), y: pos.y + D * Math.tan(pitch), z: pos.z + D * Math.sin(yaw) }, fov: FOV };
}

/**
 * 重播的機位（量測）：先從場邊遠遠看著球，最後一擊前切到網邊貼著球跟
 * @param side 站在哪一邊的邊線外（z 的正負）
 */
export function replayShot(ball, close, side) {
  if (!close) return { pos: { x: ball.x * 0.55, y: 3.7, z: side * 10.2 }, look: { x: ball.x, y: Math.min(ball.y, 3), z: Math.max(-2, Math.min(2, ball.z)) }, fov: 72 };
  return { pos: { x: ball.x * 0.95, y: 2.6 + Math.max(0, 2.4 - ball.y) * 1.3, z: ball.z + side * 5.8 }, look: { ...ball }, fov: FOV };
}
