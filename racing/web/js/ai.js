// AI 車手：沿賽車線用「純追蹤」轉向，依速度曲線控制油門/煞車，
// 遇到前車會偏移路線嘗試超車，卡住會自己回到賽道（Unity 版 AIDriver.cs 的移植）。
import { V3, clamp, clamp01, lerp, invLerp, moveTowards } from './math.js';

const _t = new V3(), PR = { index: 0, frac: 0, lateral: 0 };
const rand = (a, b) => a + Math.random() * (b - a);

export class AIDriver {
  constructor(race, car, skill = 0.96, aggression = 0.5) {
    this.race = race;
    this.car = car;
    this.track = race.track;
    this.skill = skill;
    this.aggression = aggression;
    this.wheelbase = 3.6;
    this.hint = { v: -1 };
    this.avoidOffset = 0;
    this.stuckTimer = 0;
    this.mistakeTimer = rand(2, 8);
    this.mistakeAmount = 0;
    car.steeringAssist = false;
    car.tractionControl = true;
    car.abs = true;
    car.autoGearbox = true;
    this.speedProfile = this.track.computeSpeedProfile(car.spec, skill);
  }

  getInput(c, dt) {
    const tr = this.track;
    const { index: idx, lateral } = tr.project(c.rootPos, this.hint, PR);
    const v = Math.max(c.forwardSpeed, 0);
    this.updateAvoidance(idx, lateral, dt);

    // 純追蹤轉向
    const look = 7 + v * 0.42;
    const ti = tr.wrap(idx + Math.ceil(look / tr.step));
    const off = clamp(tr.lineOffset[ti] + this.avoidOffset, -tr.halfWidth + 1.4, tr.halfWidth - 1.4);
    const target = _t.copy(tr.center[ti]).iaddS(tr.left[ti], off);
    const local = c.toLocal(target, _t);
    const alpha = Math.atan2(local.x, Math.max(local.z, 0.5));
    const steerRad = Math.atan((2 * this.wheelbase * Math.sin(alpha)) / Math.max(local.len(), 1));
    let steer = clamp((steerRad * 180) / Math.PI / c.spec.maxSteerAngle, -1, 1);
    this.mistakeTimer -= dt;
    if (this.mistakeTimer < 0) {
      this.mistakeTimer = rand(4, 12);
      this.mistakeAmount = rand(-0.04, 0.04) * (1.02 - this.skill) * 10;
    }
    steer += this.mistakeAmount * clamp01(this.mistakeTimer - 3);

    // 速度控制
    let targetV = Infinity;
    const ahead = 2 + Math.ceil((v * 0.15) / tr.step);
    for (let k = 0; k <= ahead; k++) targetV = Math.min(targetV, this.speedProfile[tr.wrap(idx + k)]);
    targetV = Math.min(targetV, this.trafficLimit());
    targetV *= lerp(1, 0.85, invLerp(2, 6, Math.abs(lateral - tr.lineOffset[idx])));

    const err = targetV - v;
    let throttle = clamp01(err * 0.35 + 0.25);
    const brake = clamp01(-err * 0.22 - 0.05);
    if (brake > 0.05) throttle = 0;
    throttle *= lerp(1, 0.75, clamp01(Math.abs(steer) - 0.5));

    if (!c.inputLocked && v < 2) this.stuckTimer += dt; else this.stuckTimer = 0;
    if (this.stuckTimer > 4) {
      this.stuckTimer = 0;
      this.race.resetCarToTrack(c);
    }
    return { steer, throttle, brake, shiftUp: false, shiftDown: false, drs: c.drsAvailable };
  }

  updateAvoidance(idx, lateral, dt) {
    const tr = this.track;
    let desired = 0;
    for (const os of this.race.states) {
      if (os.car === this.car) continue;
      const gap = tr.wrap(os.index - idx);
      const dist = gap * tr.step;
      if (dist <= 0 || dist > 35) continue;
      const olat = os.lateral;
      if (Math.abs(olat - lateral) > 3.2) continue;
      const side = tr.halfWidth - olat > tr.halfWidth + olat ? 1 : -1;
      const wanted = olat + side * 3.6 - tr.lineOffset[idx];
      const weight = 1 - dist / 35;
      if (Math.abs(wanted * weight) > Math.abs(desired)) desired = wanted * weight * (0.5 + this.aggression * 0.5);
    }
    this.avoidOffset = moveTowards(this.avoidOffset, desired, dt * 2.5);
  }

  trafficLimit() {
    let limit = Infinity;
    const me = this.car;
    for (const other of this.race.cars) {
      if (other === me) continue;
      const d = _t.setSub(other.rootPos, me.rootPos);
      const ahead = d.dot(me.fwd);
      if (ahead < 0 || ahead > 25) continue;
      if (Math.abs(d.dot(me.right)) > 2.4) continue;
      const follow = other.forwardSpeed + (ahead - 9) * 0.8;
      limit = Math.min(limit, Math.max(follow, 0));
    }
    return limit;
  }
}
