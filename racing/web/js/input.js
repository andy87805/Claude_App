// 輸入：鍵盤、手把（標準配置）、觸控按鈕。PlayerDriver 把數位按鍵平滑成類比值（Unity 版 PlayerDriver.cs 的移植）。
import { clamp, invLerp, lerp, moveTowards } from './math.js';

const keys = new Set();
const pressed = new Set(); // 這個畫面剛按下
const touch = { left: false, right: false, gas: false, brake: false };

addEventListener('keydown', (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let padPrev = [];
let padNow = [];
function pad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return p;
  return null;
}

export const Input = {
  touch,
  /** 每個畫面開頭呼叫 */
  poll() {
    const p = pad();
    padPrev = padNow;
    padNow = p ? p.buttons.map((b) => b.pressed) : [];
  },
  /** 每個畫面結尾呼叫 */
  endFrame() { pressed.clear(); },
  key: (c) => keys.has(c),
  down: (...codes) => codes.some((c) => pressed.has(c)),
  padDown: (i) => !!padNow[i] && !padPrev[i],
  padHeld: (i) => !!padNow[i],
  get shiftUp() { return this.down('KeyE', 'ShiftRight') || this.padDown(5); },
  get shiftDown() { return this.down('KeyQ', 'ControlRight') || this.padDown(4); },
  get drs() { return keys.has('Space') || this.padHeld(2) || touch.drs; },
  get camera() { return this.down('KeyC') || this.padDown(3); },
  get reset() { return this.down('KeyR') || this.padDown(8); },
  get pause() { return this.down('Escape', 'KeyP') || this.padDown(9); },
  get lookBack() { return keys.has('KeyB') || this.padHeld(11); },
  axes() {
    const r = { throttle: 0, brake: 0, steer: 0, analog: false };
    if (keys.has('KeyW') || keys.has('ArrowUp') || touch.gas) r.throttle = 1;
    if (keys.has('KeyS') || keys.has('ArrowDown') || touch.brake) r.brake = 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft') || touch.left) r.steer -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight') || touch.right) r.steer += 1;
    const p = pad();
    if (p) {
      let s = p.axes[0] || 0;
      s = Math.abs(s) < 0.06 ? 0 : Math.sign(s) * ((Math.abs(s) - 0.06) / 0.94) ** 1.4;
      const t = p.buttons[7] ? p.buttons[7].value : 0;
      const b = p.buttons[6] ? p.buttons[6].value : 0;
      if (Math.abs(s) > 0.01 || t > 0.02 || b > 0.02) {
        r.analog = true;
        if (Math.abs(s) > Math.abs(r.steer)) r.steer = s;
        r.throttle = Math.max(r.throttle, t);
        r.brake = Math.max(r.brake, b);
      }
    }
    return r;
  },
};

export class PlayerDriver {
  constructor() {
    this.steer = 0; this.throttle = 0; this.brake = 0;
    this.pendingUp = false; this.pendingDown = false;
  }

  /** 每個畫面呼叫（記住單次按鍵，交給下一個物理步） */
  frame() {
    if (Input.shiftUp) this.pendingUp = true;
    if (Input.shiftDown) this.pendingDown = true;
  }

  getInput(c, dt) {
    const a = Input.axes();
    if (a.analog) {
      this.steer = a.steer; this.throttle = a.throttle; this.brake = a.brake;
    } else {
      const speedFactor = lerp(1, 0.55, invLerp(20, 80, c.forwardSpeed));
      const target = a.steer;
      const returning = Math.abs(target) < 0.01 || Math.sign(target) !== Math.sign(this.steer);
      const rate = returning ? 4.5 : 2.6 * speedFactor;
      this.steer = moveTowards(this.steer, target, rate * dt);
      this.throttle = moveTowards(this.throttle, a.throttle, 7 * dt);
      this.brake = moveTowards(this.brake, a.brake, 10.5 * dt);
    }
    const input = {
      steer: clamp(this.steer, -1, 1), throttle: this.throttle, brake: this.brake,
      shiftUp: this.pendingUp, shiftDown: this.pendingDown, drs: Input.drs,
    };
    this.pendingUp = this.pendingDown = false;
    return input;
  }
}
