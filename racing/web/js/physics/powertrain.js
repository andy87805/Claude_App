// 動力總成：引擎（扭力曲線、斷油、引擎煞車）、離合器、8 速無段換檔、ERS（與 Unity 版 Powertrain.cs 相同）
import { torqueAt } from './spec.js';
import { clamp, clamp01, lerp, moveTowards } from '../math.js';

const REVERSE_RATIO = 3.2;
const RAD_TO_RPM = 60 / (2 * Math.PI);

export class Powertrain {
  constructor(spec) {
    this.spec = spec;
    this.gear = 1; // -1 倒檔、0 空檔、1..8
    this.rpm = spec.idleRpm;
    this.ersEnergy = spec.ersCapacity * 0.85;
    this.ersDeploying = false;
    this.ersHarvesting = false;
    this.limiter = false;
    this.clutchSlipping = false;
    this.shiftTimer = 0;
    this.lastShiftDirection = 0;
    this.lastShiftTime = -10;
    this.notStoppedSince = 0;
  }

  get gearCount() { return this.spec.gearRatios.length; }
  get shifting() { return this.shiftTimer > 0; }

  totalRatio(g) {
    const s = this.spec;
    if (g === 0) return 0;
    if (g < 0) return -REVERSE_RATIO * s.finalDrive;
    return s.gearRatios[clamp(g - 1, 0, s.gearRatios.length - 1)] * s.finalDrive;
  }

  shiftUp(time) {
    if (this.gear >= this.gearCount || this.shifting) return;
    this.gear = this.gear < 0 ? 0 : this.gear + 1;
    this.beginShift(1, time);
  }

  shiftDown(time) {
    if (this.gear <= -1 || this.shifting) return;
    this.gear--;
    this.beginShift(-1, time);
  }

  beginShift(dir, time) {
    this.shiftTimer = this.spec.shiftTime;
    this.lastShiftDirection = dir;
    this.lastShiftTime = time;
  }

  /** 自動換檔（停住時持續踩煞車 0.6 秒會切到倒檔） */
  autoShift(axleOmega, throttle, brake, forwardSpeed, time) {
    if (this.shifting) return;
    const s = this.spec;
    const stoppedOnBrake = forwardSpeed < 0.5 && brake > 0.5 && throttle < 0.05;
    if (!stoppedOnBrake) this.notStoppedSince = time;
    const wantReverse = stoppedOnBrake && time - this.notStoppedSince > 0.6;
    if (this.gear > 0) {
      if (this.rpm > s.autoUpshiftRpm && this.gear < this.gearCount) this.shiftUp(time);
      else if (this.gear > 1) {
        // 看「車速」對應的轉速，不看輪速：煞車時後輪一打滑輪速就掉，會一路誤降到 1 檔，引擎煞車再把後輪拖到鎖死
        const roadOmega = Math.max(Math.abs(axleOmega), Math.abs(forwardSpeed) / s.wheelRadius);
        const road = roadOmega * RAD_TO_RPM;
        if (road * this.totalRatio(this.gear) < s.autoDownshiftRpm && road * this.totalRatio(this.gear - 1) < s.maxRpm - 600) this.shiftDown(time);
      }
      if (wantReverse) { this.gear = -1; this.beginShift(-1, time); }
    } else {
      if (throttle > 0.1 && forwardSpeed > -0.5) { this.gear = 1; this.beginShift(1, time); }
      else if (this.gear === 0 && wantReverse) { this.gear = -1; this.beginShift(-1, time); }
    }
  }

  /** 回傳傳到後軸的總扭力（正 = 前進） */
  step(throttle, brake, axleOmega, allowErs, dt) {
    const s = this.spec;
    if (this.shiftTimer > 0) this.shiftTimer -= dt;
    const ratio = this.totalRatio(this.gear);
    const rpmFromWheels = Math.abs(axleOmega * RAD_TO_RPM * ratio);

    const engageRpm = s.idleRpm * 1.6;
    this.clutchSlipping = this.gear === 0 || rpmFromWheels < engageRpm;
    if (this.clutchSlipping) {
      let target = lerp(s.idleRpm, s.launchRpm, throttle);
      if (this.gear === 0) target = lerp(s.idleRpm, s.maxRpm, throttle);
      target = Math.max(target, rpmFromWheels);
      this.rpm = moveTowards(this.rpm, target, 40000 * dt);
    } else {
      this.rpm = rpmFromWheels;
    }

    this.limiter = this.rpm >= s.maxRpm;
    const effThrottle = this.shifting || this.limiter ? 0 : throttle;
    const drive = torqueAt(this.rpm) * effThrottle;
    const engineBrake = (1 - throttle) * s.engineBrakeTorque * (this.rpm / s.maxRpm);
    const engineOmega = Math.max(this.rpm / RAD_TO_RPM, 100);

    this.ersDeploying = allowErs && effThrottle > 0.92 && this.ersEnergy > 0 && this.gear > 0;
    this.ersHarvesting = !this.ersDeploying && (brake > 0.05 || throttle < 0.05) && this.gear > 0
      && rpmFromWheels > 3000 && this.ersEnergy < s.ersCapacity;
    let ersTorque = 0;
    if (this.ersDeploying) {
      ersTorque = Math.min(s.ersPower / engineOmega, 220);
      this.ersEnergy -= ersTorque * engineOmega * dt;
    } else if (this.ersHarvesting) {
      const harvest = s.ersHarvestPower * clamp01(brake * 1.2 + 0.25);
      const t = Math.min(harvest / engineOmega, 220);
      ersTorque = -t;
      this.ersEnergy += t * engineOmega * dt * 0.9;
    }
    this.ersEnergy = clamp(this.ersEnergy, 0, s.ersCapacity);

    if (this.gear === 0) return 0;
    let engineTorque = drive - engineBrake + ersTorque;
    if (this.clutchSlipping && rpmFromWheels < 1 && throttle < 0.05) engineTorque = 0;
    return engineTorque * ratio * s.drivetrainEfficiency;
  }

  reflectedInertiaPerWheel() {
    if (this.gear === 0 || this.clutchSlipping) return 0;
    const r = this.totalRatio(this.gear);
    return this.spec.engineInertia * r * r * 0.5;
  }
}
