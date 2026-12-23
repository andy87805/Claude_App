// 輪胎模型：簡化 Pacejka「Magic Formula」+ 正規化合成滑移（摩擦圓）
// + 負載敏感度 + 溫度窗口 + 磨耗 + 鬆弛長度（與 Unity 版 TireModel.cs 相同）。
import { clamp, clamp01 } from '../math.js';

export class TireModel {
  constructor(p, startTemp = 85) {
    this.p = p;
    this.magicB = Math.tan(Math.PI / (2 * p.shapeC)); // 讓峰值落在正規化滑移 s = 1
    this.temperature = startTemp;
    this.wear = 0;
    this.slipAngleLag = 0;
    this.slipRatio = 0;
    this.slipAngle = 0;
    this.combinedSlip = 0;
    this.gripFactor = 1;
    this.fx = 0;
    this.fy = 0;
  }

  peakMu(load) {
    const p = this.p;
    return Math.max(0.5, p.mu * (1 - (p.loadSensitivity * (load - p.nominalLoad)) / p.nominalLoad));
  }

  magic(s) { return Math.sin(this.p.shapeC * Math.atan(this.magicB * s)); }

  /** 回傳接地面座標的輪胎力，存在 this.fx / this.fy。vx 沿輪胎方向、vy 往右。 */
  compute(vx, vy, omegaR, load, surfaceGrip, dt) {
    const p = this.p;
    if (load <= 0) {
      this.slipRatio = this.slipAngle = this.combinedSlip = 0;
      this.fx = this.fy = 0;
      return;
    }
    const absVx = Math.abs(vx);
    this.slipRatio = (omegaR - vx) / Math.max(absVx, 3.0);
    const target = Math.atan2(vy, Math.max(absVx, 4.0));
    const k = clamp01(((absVx + 2) * dt) / p.relaxationLength);
    this.slipAngleLag += (target - this.slipAngleLag) * k;
    this.slipAngle = this.slipAngleLag;

    const sx = this.slipRatio / p.peakSlipRatio;
    const sy = Math.tan(this.slipAngle) / Math.tan(p.peakSlipAngle);
    const s = Math.sqrt(sx * sx + sy * sy);
    this.combinedSlip = s;
    if (s < 1e-6) { this.fx = this.fy = 0; return; }

    this.gripFactor = this.thermalGrip() * (1 - p.wearGripLoss * this.wear) * surfaceGrip;
    const f = this.peakMu(load) * this.gripFactor * load * this.magic(s);
    this.fx = f * (sx / s) * p.muLongScale;
    this.fy = -f * (sy / s);
  }

  /** 縱向力對輪速的斜率（隱式積分用） */
  longitudinalStiffness(vx, load, R) {
    const p = this.p;
    const mu = this.peakMu(load) * this.gripFactor;
    const slope = (mu * load * this.magicB * p.shapeC) / p.peakSlipRatio;
    return (slope * R) / Math.max(Math.abs(vx), 3.0);
  }

  thermalGrip() {
    const d = (this.temperature - this.p.optimalTemp) / this.p.tempWindow;
    return clamp(1 - this.p.tempGripLoss * d * d, 0.72, 1);
  }

  updateThermal(fx, fy, vx, vy, omegaR, load, speed, dt) {
    const p = this.p;
    const slipPower = Math.abs(fx * (omegaR - vx)) + Math.abs(fy * vy);
    const heat = slipPower * p.heatFromSlip + load * speed * p.heatFromLoad * 1000;
    const cool = (this.temperature - p.ambientTemp) * (p.coolBase + p.coolSpeed * speed);
    this.temperature = clamp(this.temperature + (heat * 0.001 - cool) * dt, p.ambientTemp - 5, 160);
    this.wear = clamp01(this.wear + slipPower * p.wearRate * dt);
  }
}
