// 球員移動：跑、衝刺、側身移動、蓄力跳、魚躍、體力
import {
  PLAYER_GRAVITY, RUN_SPEED, SPRINT_SPEED, ACCEL, STAMINA_MAX, SPRINT_COST, STAMINA_REGEN, SPRINT_RECOVER,
  JUMP_CHARGE_TIME, JUMP_FULL_TIME, JUMP_HEIGHT, BAM_HEIGHT, BAM_WINDOW, BAM_STAMINA, JUMP_DRAIN, SPRINT_LATE, DIVE_NET,
  DIVE_COST, DIVE_SPEED, DIVE_DRAG, DIVE_TIME, ROLL_SPEED, ROLL_DRAG, DOWN_TIME, GROGGY_TIME, GROGGY_REGEN, ROLL_RANGE, ROLL_SIDE, ROLL_TIME, ROLL_UP, CONCUSS_TIME, KNOCK_SLIDE, KNOCK_DRAG, CONCUSS_SPEED, ARENA,
} from './constants.js';
import { clone } from './vec.js';

/**
 * 一步的操作。按住型：sprint／strafe／jump（按住蓄力、放開起跳）／hitHeld／setHeld／diveHeld；
 * 按下那一刻：hit／set／dive／call（拿球）；shout：快速語音編號
 */
export function emptyCommand() {
  return {
    move: { x: 0, z: 0 }, aim: { x: 0, z: 0 }, sprint: false, strafe: false, jump: false,
    hit: false, hitHeld: false, set: false, setHeld: false, dive: false, diveHeld: false, call: false, shout: 0,
  };
}

/** 每一球開始時歸零的動作狀態 */
export const freshAction = () => ({
  jumpHold: 0, bam: false, wasStrafe: false, takeoff: null, sprinting: false, airJumps: 0, wasJump: false,
  hitCharge: 0, charging: false, spikeReady: null, receiveBuffer: 0,
  setCharge: 0, setting: false, setQueue: null, forwardHold: 0,
  blockTime: -1, blockShift: 0, blockLean: 0, serveCharge: 0,
});

export function createPlayer({ id, team, number, isHuman, pos }) {
  return {
    id, team, number, isHuman,
    pos: clone(pos), vel: { x: 0, y: 0, z: 0 },
    facing: team === 0 ? 0 : Math.PI, // 面向網子（+x 或 -x）
    onGround: true, stamina: STAMINA_MAX, winded: false,
    state: 'idle', stateTime: 0, downTime: DOWN_TIME,
    hitKind: null, hitTime: -1,
    knocked: false, // 正因為被撞倒而躺著
    roll: false, groggy: false, // 這次魚躍是翻滾；體力不夠累倒了
    ...freshAction(),
  };
}

function setState(p, s) {
  if (p.state !== s) { p.state = s; p.stateTime = 0; }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 跳躍量表：蓄滿後維持滿格一陣子，接著發白光（這時放開是 BAM），再不放就一路退到零 */
export function jumpGauge(hold) {
  if (hold < JUMP_CHARGE_TIME) return { level: hold / JUMP_CHARGE_TIME, bam: false };
  const lit = JUMP_CHARGE_TIME + JUMP_FULL_TIME;
  if (hold < lit) return { level: 1, bam: false };
  if (hold <= lit + BAM_WINDOW) return { level: 1, bam: true };
  return { level: Math.max(0, 1 - (hold - lit - BAM_WINDOW) / JUMP_DRAIN), bam: false };
}

export const jumpSpeed = (height) => Math.sqrt(2 * PLAYER_GRAVITY * height);

function takeOff(p) {
  const g = jumpGauge(p.jumpHold);
  p.bam = g.bam && p.stamina >= BAM_STAMINA;
  if (p.bam) p.stamina = 0;
  p.vel.y = jumpSpeed(p.bam ? BAM_HEIGHT : JUMP_HEIGHT[0] + (JUMP_HEIGHT[1] - JUMP_HEIGHT[0]) * g.level);
  p.takeoff = { x: p.pos.x, z: p.pos.z };
  p.onGround = false;
  p.jumpHold = p.airJumps = 0;
  setState(p, 'jump');
}

/** 撲倒 t 秒後滑了多遠 */
export const diveSlide = (t) => DIVE_SPEED / DIVE_DRAG * (1 - Math.exp(-DIVE_DRAG * Math.min(t, DIVE_TIME)));

/** 魚躍：往 target 撲過去；球在身體側邊不遠處是翻滾，在正面是撲倒，兩種都一律用全力。體力不夠也撲得出去，但撲得近而且會累倒 */
function startDive(p, target, cmd) {
  const enough = p.stamina >= DIVE_COST;
  const strength = 0.55 + 0.45 * Math.min(1, p.stamina / DIVE_COST);
  p.stamina = Math.max(0, p.stamina - DIVE_COST);
  let dx, dz, dist = 1.2;
  if (target) { dx = target.x - p.pos.x; dz = target.z - p.pos.z; dist = Math.hypot(dx, dz); } else if (Math.hypot(cmd.move.x, cmd.move.z) > 0.01) { dx = cmd.move.x; dz = cmd.move.z; } else { dx = Math.cos(p.facing); dz = Math.sin(p.facing); }
  const l = Math.hypot(dx, dz) || 1;
  p.groggy = !enough;
  const side = Math.abs(Math.sin(Math.atan2(dz, dx) - p.facing));
  p.roll = enough && !!target && dist < ROLL_RANGE && side > ROLL_SIDE;
  p.downTime = !enough ? GROGGY_TIME : p.roll ? ROLL_UP : DOWN_TIME;
  const sp = (p.roll ? ROLL_SPEED : DIVE_SPEED) * strength;
  p.vel.x = (dx / l) * sp; p.vel.z = (dz / l) * sp;
  if (dist > 0.05) p.facing = Math.atan2(dz, dx);
  p.jumpHold = 0;
  setState(p, 'dive');
}

/** @param diveTarget 魚躍要撲向的位置（由比賽算出球的落點） */
export function stepPlayer(p, cmd, dt, diveTarget = null) {
  p.stateTime += dt;
  const mx = cmd.move.x, mz = cmd.move.z;
  const mlen = Math.hypot(mx, mz);
  const strafeEdge = cmd.strafe && !p.wasStrafe;
  p.wasStrafe = cmd.strafe;

  if (p.state === 'dive') {
    const keep = Math.exp(-(p.roll ? ROLL_DRAG : DIVE_DRAG) * dt);
    p.vel.x *= keep; p.vel.z *= keep;
    if (p.stateTime >= (p.roll ? ROLL_TIME : DIVE_TIME)) { setState(p, 'down'); if (!p.roll) { p.vel.x = 0; p.vel.z = 0; } } // 翻滾會一路滑到站起來
  } else if (p.state === 'down') {
    const keep = p.roll ? Math.exp(-ROLL_DRAG * dt) : 1 - KNOCK_DRAG * dt;
    p.vel.x *= keep; p.vel.z *= keep;
    if (p.groggy) p.stamina += GROGGY_REGEN * dt;
    if (p.stateTime >= p.downTime) { setState(p, 'idle'); p.knocked = p.groggy = p.roll = false; }
  } else if (p.onGround) {
    if (cmd.dive) {
      startDive(p, diveTarget, cmd);
    } else {
      // 體力用光就進入喘氣狀態，回到 SPRINT_RECOVER 才能再衝刺（不然會一步衝刺一步跑步地抖動）
      if (p.stamina < SPRINT_COST * dt) p.winded = true;
      else if (p.stamina >= SPRINT_RECOVER) p.winded = false;
      // 側移時不能衝刺；蓄跳蓄到一半才按也來不及，已經在衝的可以繼續
      const canSprint = cmd.sprint && mlen > 0.01 && !p.winded && !cmd.strafe && (p.sprinting || p.jumpHold < SPRINT_LATE);
      p.sprinting = canSprint;
      const top = canSprint ? SPRINT_SPEED : RUN_SPEED;
      const k = mlen > 1 ? 1 / mlen : 1;
      const tx = mx * k * top, tz = mz * k * top;
      const dvx = tx - p.vel.x, dvz = tz - p.vel.z;
      const dv = Math.hypot(dvx, dvz);
      const maxDv = ACCEL * dt;
      if (dv <= maxDv) { p.vel.x = tx; p.vel.z = tz; } else { p.vel.x += dvx / dv * maxDv; p.vel.z += dvz / dv * maxDv; }
      if (canSprint) p.stamina -= SPRINT_COST * dt;
      else p.stamina += STAMINA_REGEN * dt;
      if (cmd.strafe) p.facing = Math.atan2(cmd.aim.z - p.pos.z, cmd.aim.x - p.pos.x);
      else if (mlen > 0.01) p.facing = Math.atan2(mz, mx);
      // 按住蓄力、放開起跳；蓄力中按側身鍵取消
      if (strafeEdge && p.jumpHold > 0) p.jumpHold = -1;
      if (cmd.jump) { if (p.jumpHold >= 0) p.jumpHold += dt; } else if (p.jumpHold > 0) takeOff(p); else p.jumpHold = 0;
      if (p.onGround) setState(p, Math.hypot(p.vel.x, p.vel.z) > 0.3 ? 'run' : 'idle');
    }
  }

  // 在空中亂按跳躍，按到第三次會摔倒
  p.fumbled = false;
  if (!p.onGround && p.state === 'jump' && cmd.jump && !p.wasJump && ++p.airJumps >= 3) p.fumbled = true;
  p.wasJump = cmd.jump;

  // 空中：重力；水平速度保持（衝刺起跳會一路帶著衝力）
  if (!p.onGround) p.vel.y -= PLAYER_GRAVITY * dt;
  p.pos.x += p.vel.x * dt;
  p.pos.y += p.vel.y * dt;
  p.pos.z += p.vel.z * dt;
  if (p.pos.y <= 0 && !p.onGround) {
    p.pos.y = 0; p.vel.y = 0; p.onGround = true; p.bam = false;
    p.blockTime = -1; p.blockShift = p.blockLean = 0;
    if (p.state === 'jump') setState(p, 'idle');
  }

  // 不能過網；魚躍撲進網子會撞暈，跳起來碰到不會
  p.concussed = false;
  const s = p.team === 0 ? 1 : -1; // 往網的方向
  const toNet = p.vel.x * s;
  if (p.state === 'dive' && toNet > CONCUSS_SPEED && p.pos.x * s > -0.2 - (DIVE_NET - 0.2) * toNet / Math.hypot(p.vel.x, p.vel.z)) {
    p.concussed = true; // 頭先撞到，所以越正面撲、停得離網越遠
    p.vel.x = 0;
  }
  if (p.pos.x * s > -0.2) {
    p.pos.x = -0.2 * s;
    if (p.vel.x * s > 0) p.vel.x = 0;
  }
  // 最遠跑到護罩邊
  p.pos.x = clamp(p.pos.x, 0.3 - ARENA.x, ARENA.x - 0.3);
  p.pos.z = clamp(p.pos.z, 0.3 - ARENA.z, ARENA.z - 0.3);
  p.stamina = clamp(p.stamina, 0, STAMINA_MAX);
}

/** 被隊友撞倒或撲進網子：要花時間起身。by 是撞他的人，會往反方向滑一小段 */
export function knockDown(p, by = null) {
  const dx = by ? p.pos.x - by.pos.x : 0, dz = by ? p.pos.z - by.pos.z : 0, d = Math.hypot(dx, dz) || 1;
  p.vel.x = (dx / d) * KNOCK_SLIDE; p.vel.z = (dz / d) * KNOCK_SLIDE;
  p.state = 'down';
  p.stateTime = 0;
  p.downTime = CONCUSS_TIME;
  p.knocked = true;
  p.groggy = p.roll = false;
  Object.assign(p, { charging: false, hitCharge: 0, setting: false, setCharge: 0, jumpHold: 0, blockTime: -1, sprinting: false });
}
