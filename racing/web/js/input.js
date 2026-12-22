// 輸入：鍵盤、手把（標準配置）、觸控按鈕。PlayerDriver 把數位按鍵平滑成類比值（Unity 版 PlayerDriver.cs 的移植）。
import { clamp } from './math.js';
import { KeyboardSmoother, padSteer } from './driverinput.js';

const keys = new Set();
const pressed = new Set(); // 這個畫面剛按下
const touch = { left: false, right: false, gas: false, brake: false };

addEventListener('keydown', (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  // 選單按鈕要能用空白鍵按下去
  if (/^Arrow/.test(e.code) || (e.code === 'Space' && !(e.target && e.target.tagName === 'BUTTON'))) e.preventDefault();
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
  /** 手把轉向：靈敏度（0.5–2）、死區（0–0.2），由選單設定 */
  pad: { steerSens: 1, deadzone: 0.06 },
  /** 傾斜手機轉向的感應器（tilt.js 的 TiltSensor）；不是觸控裝置時是 null */
  tilt: null,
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
    // analog：手把，全部直接用；tilt：轉向直接用，油門、煞車仍是按鈕，要平滑
    const r = { throttle: 0, brake: 0, steer: 0, analog: false, tilt: false };
    if (keys.has('KeyW') || keys.has('ArrowUp') || touch.gas) r.throttle = 1;
    if (keys.has('KeyS') || keys.has('ArrowDown') || touch.brake) r.brake = 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft') || touch.left) r.steer -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight') || touch.right) r.steer += 1;
    if (this.tilt && this.tilt.state === 'on') {
      r.tilt = true;
      if (Math.abs(this.tilt.steer) > Math.abs(r.steer)) r.steer = this.tilt.steer;
    }
    const p = pad();
    if (p) {
      const s = padSteer(p.axes[0] || 0, this.pad.steerSens, this.pad.deadzone);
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
    this.smooth = new KeyboardSmoother();
    this.pendingUp = false; this.pendingDown = false;
  }

  /** 每個畫面呼叫（記住單次按鍵，交給下一個物理步） */
  frame() {
    if (Input.shiftUp) this.pendingUp = true;
    if (Input.shiftDown) this.pendingDown = true;
  }

  getInput(c, dt) {
    const a = Input.axes();
    let steer, throttle, brake;
    if (a.analog) {
      ({ steer, throttle, brake } = a);
      c.digitalInput = false;
    } else {
      ({ steer, throttle, brake } = this.smooth.update(a, c, dt));
      if (a.tilt) steer = a.steer;
      c.digitalInput = !a.tilt;
    }
    const input = {
      steer: clamp(steer, -1, 1), throttle, brake,
      shiftUp: this.pendingUp, shiftDown: this.pendingDown, drs: Input.drs,
    };
    this.pendingUp = this.pendingDown = false;
    return input;
  }
}
