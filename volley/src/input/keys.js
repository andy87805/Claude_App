// 按鍵 → 操作。用 KeyboardEvent.code（實體按鍵位置），不受注音輸入法、大寫鎖定、鍵盤配置影響
import { getLang } from '../ui/text.js';

const FORWARD = ['KeyW', 'ArrowUp'], BACK = ['KeyS', 'ArrowDown'], RIGHT = ['KeyD', 'ArrowRight'], LEFT = ['KeyA', 'ArrowLeft'];
const MOVE_KEYS = [...FORWARD, ...BACK, ...RIGHT, ...LEFT];

export function moveAxes(codes) {
  const on = (list) => (list.some((c) => codes.has(c)) ? 1 : 0);
  return { forward: on(FORWARD) - on(BACK), right: on(RIGHT) - on(LEFT) };
}

export const isStrafe = (codes) => codes.has('ShiftLeft') || codes.has('ShiftRight');

/** 衝刺：按住 Ctrl，或連按兩下方向鍵（放開所有方向鍵才停） */
export function createSprint(window = 0.28, options = { doubleTap: true, sprintToggle: false }) {
  let lastKey = null, lastTime = -9, tapped = false, held = false;
  return {
    press(code, time) {
      if (options.sprintToggle && code.startsWith('Control')) held = !held;
      if (!MOVE_KEYS.includes(code)) return;
      if (code === lastKey && options.doubleTap && time - lastTime < window) tapped = true;
      lastKey = code; lastTime = time;
    },
    active(codes) {
      if (!MOVE_KEYS.some((c) => codes.has(c))) tapped = false;
      return tapped || held || codes.has('ControlLeft') || codes.has('ControlRight');
    },
    reset() { tapped = held = false; lastKey = null; },
  };
}

/** 快速語音（數字鍵 1–9）。前三個與 6、7 會影響電腦隊友 */
export const SHOUTS = [null, '我來！', '交給你！', '傳給我！', '好球！', '抱歉！', '快球！', '舉高一點！', '小心！', '加油！'];
const SHOUTS_EN = [null, 'I got it!', 'Yours!', 'To me!', 'Nice!', 'Sorry!', 'Quick!', 'High!', 'Careful!', "Let's go!"];
export const shoutText = (i) => (getLang() === 'zh' ? SHOUTS : SHOUTS_EN)[i];
export const shoutOf = (code) => Number(/^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1] ?? 0);
