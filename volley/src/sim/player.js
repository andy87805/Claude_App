// 球員移動：跑步、衝刺、體力、起跳、魚躍
import {
  GRAVITY, RUN_SPEED, SPRINT_SPEED, ACCEL, STAMINA_MAX, SPRINT_COST, STAMINA_REGEN,
  JUMP_SPEED, DIVE_COST, DIVE_SPEED, DIVE_TIME, DOWN_TIME, SPRINT_RECOVER,
} from './constants.js';
import { clone } from './vec.js';

export function emptyCommand() {
  return { move: { x: 0, z: 0 }, sprint: false, jump: false, hit: false, hitHeld: false, dive: false, aim: { x: 0, z: 0 } };
}

export function createPlayer({ id, team, number, isHuman, pos }) {
  return {
    id, team, number, isHuman,
    pos: clone(pos), vel: { x: 0, y: 0, z: 0 },
    facing: team === 0 ? 0 : Math.PI, // 面向網子（+x 或 -x）
    onGround: true, stamina: STAMINA_MAX, winded: false,
    state: 'idle', stateTime: 0,
    hitKind: null, hitTime: -1, serveCharge: 0,
    knocked: false, // 正因為被隊友撞倒而躺著
  };
}

function setState(p, s) {
  if (p.state !== s) { p.state = s; p.stateTime = 0; }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function stepPlayer(p, cmd, dt) {
  p.stateTime += dt;
  const mx = cmd.move.x, mz = cmd.move.z;
  const mlen = Math.hypot(mx, mz);

  if (p.state === 'dive') {
    if (p.stateTime >= DIVE_TIME) { setState(p, 'down'); p.vel.x = 0; p.vel.z = 0; }
  } else if (p.state === 'down') {
    if (p.stateTime >= DOWN_TIME) { setState(p, 'idle'); p.knocked = false; }
  } else if (p.onGround) {
    // 魚躍
    if (cmd.dive && p.stamina >= DIVE_COST) {
      p.stamina -= DIVE_COST;
      const dir = mlen > 0.01 ? { x: mx / mlen, z: mz / mlen } : { x: Math.cos(p.facing), z: Math.sin(p.facing) };
      p.vel.x = dir.x * DIVE_SPEED; p.vel.z = dir.z * DIVE_SPEED;
      p.facing = Math.atan2(dir.z, dir.x);
      setState(p, 'dive');
    } else {
      // 體力用光就進入喘氣狀態，回到 SPRINT_RECOVER 才能再衝刺（不然會一步衝刺一步跑步地抖動）
      if (p.stamina < SPRINT_COST * dt) p.winded = true;
      else if (p.stamina >= SPRINT_RECOVER) p.winded = false;
      const canSprint = cmd.sprint && mlen > 0.01 && !p.winded;
      const top = canSprint ? SPRINT_SPEED : RUN_SPEED;
      const k = mlen > 1 ? 1 / mlen : 1;
      const tx = mx * k * top, tz = mz * k * top;
      const dvx = tx - p.vel.x, dvz = tz - p.vel.z;
      const dv = Math.hypot(dvx, dvz);
      const maxDv = ACCEL * dt;
      if (dv <= maxDv) { p.vel.x = tx; p.vel.z = tz; } else { p.vel.x += dvx / dv * maxDv; p.vel.z += dvz / dv * maxDv; }
      if (canSprint) p.stamina -= SPRINT_COST * dt;
      else p.stamina += STAMINA_REGEN * dt;
      if (mlen > 0.01) p.facing = Math.atan2(mz, mx);
      if (cmd.jump) { p.vel.y = JUMP_SPEED; p.onGround = false; setState(p, 'jump'); }
      else setState(p, Math.hypot(p.vel.x, p.vel.z) > 0.3 ? 'run' : 'idle');
    }
  }

  // 空中：重力；水平速度保持
  if (!p.onGround) p.vel.y -= GRAVITY * dt;
  p.pos.x += p.vel.x * dt;
  p.pos.y += p.vel.y * dt;
  p.pos.z += p.vel.z * dt;
  if (p.pos.y <= 0 && !p.onGround) {
    p.pos.y = 0; p.vel.y = 0; p.onGround = true;
    if (p.state === 'jump') setState(p, 'idle');
  }

  // 不能過網；場外可以跑一段。撞到網時去掉往網的速度，在空中還往網衝＝觸網
  p.netTouch = false;
  const s = p.team === 0 ? 1 : -1; // 往網的方向
  if (p.pos.x * s > -0.2) {
    if (!p.onGround && p.vel.x * s > 0.5) p.netTouch = true;
    p.pos.x = -0.2 * s;
    if (p.vel.x * s > 0) p.vel.x = 0;
  }
  p.pos.x = clamp(p.pos.x, -12, 12);
  p.pos.z = clamp(p.pos.z, -7, 7);
  p.stamina = clamp(p.stamina, 0, STAMINA_MAX);
}

/** 被隊友撞倒：跟魚躍後一樣要花時間起身 */
export function knockDown(p) {
  p.vel.x = p.vel.z = 0;
  p.state = 'down';
  p.stateTime = 0;
  p.knocked = true;
}
