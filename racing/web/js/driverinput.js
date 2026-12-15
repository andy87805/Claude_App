// 鍵盤（數位）輸入平滑：把 0/1 的按鍵變成連續的轉向、油門、煞車。
// 不碰瀏覽器 API，所以 Node 的測試也能用同一份程式。
import { clamp, invLerp, lerp, moveTowards } from './math.js';

export class KeyboardSmoother {
  constructor() { this.steer = 0; this.throttle = 0; this.brake = 0; }

  /** a：{ steer -1..1, throttle 0/1, brake 0/1 }；c：車；dt：物理步長 */
  update(a, c, dt) {
    const v = Math.max(0, c.forwardSpeed);
    const target = a.steer;
    const returning = Math.abs(target) < 0.01 || Math.sign(target) !== Math.sign(this.steer);
    // 車上的轉向輔助會把方向限制在最大抓地力的角度，所以按住方向鍵就是「轉到極限」，不會過頭；
    // 這裡只需要讓變化不要太突然。放開時回正稍快一點。
    const rate = (returning ? 4.2 : 3.4) * lerp(1, 0.75, invLerp(20, 80, v));
    this.steer = clamp(moveTowards(this.steer, target, rate * dt), -1, 1);
    this.throttle = moveTowards(this.throttle, a.throttle, (a.throttle > this.throttle ? 4 : 10) * dt);
    this.brake = moveTowards(this.brake, a.brake, (a.brake > this.brake ? 8 : 12) * dt);
    return this;
  }
}

/**
 * 手把搖桿 → 轉向（−1..1）。deadzone：死區（0–0.2）；sens：靈敏度（0.5–2，1 = 預設手感）。
 * 扣掉死區後：靈敏度 > 1 時提早打滿（推到 1/sens 就是滿舵）；< 1 時加大曲線指數，中央更細膩，推到底仍是滿舵。
 */
export function padSteer(raw, sens = 1, deadzone = 0.06) {
  const a = Math.min(1, Math.abs(raw));
  if (a < deadzone || a === 0) return 0;
  const x = Math.min(1, ((a - deadzone) / (1 - deadzone)) * Math.max(1, sens));
  return Math.sign(raw) * x ** (1.4 / Math.sqrt(Math.min(1, sens)));
}
