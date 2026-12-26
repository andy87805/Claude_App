// 按鍵 → 操作。用 KeyboardEvent.code（實體按鍵位置），不受注音輸入法、大寫鎖定、鍵盤配置影響
// keys 是玩家的按鍵設定（bindings.js）
import { getLang } from '../ui/text.js';
import { DEFAULT_KEYS, MOVES, has, isDown } from './bindings.js';

export function moveAxes(codes, keys = DEFAULT_KEYS) {
  const on = (action) => (isDown(keys, action, codes) ? 1 : 0);
  return { forward: on('forward') - on('back'), right: on('right') - on('left') };
}

export const isStrafe = (codes, keys = DEFAULT_KEYS) => isDown(keys, 'strafe', codes);

/** 衝刺：按住衝刺鍵，或連按兩下方向鍵（放開所有方向鍵才停） */
export function createSprint(window = 0.28, options = { doubleTap: true, sprintToggle: false }) {
  const keys = () => options.keys ?? DEFAULT_KEYS; // 每次都重新讀：玩到一半也能改按鍵
  let lastKey = null, lastTime = -9, tapped = false, held = false;
  return {
    press(code, time) {
      if (options.sprintToggle && has(keys(), 'sprint', code)) held = !held;
      if (!MOVES.some((a) => has(keys(), a, code))) return;
      if (code === lastKey && options.doubleTap && time - lastTime < window) tapped = true;
      lastKey = code; lastTime = time;
    },
    active(codes) {
      if (!MOVES.some((a) => isDown(keys(), a, codes))) tapped = false;
      return tapped || held || isDown(keys(), 'sprint', codes);
    },
    reset() { tapped = held = false; lastKey = null; },
  };
}

/** 快速語音（預設是數字鍵 1–9）。前三個與 6、7 會影響電腦隊友 */
export const SHOUTS = [null, '我來！', '交給你！', '傳給我！', '好球！', '抱歉！', '快球！', '舉高一點！', '小心！', '加油！'];
const SHOUTS_EN = [null, 'I got it!', 'Yours!', 'To me!', 'Nice!', 'Sorry!', 'Quick!', 'High!', 'Careful!', "Let's go!"];
export const shoutText = (i) => (getLang() === 'zh' ? SHOUTS : SHOUTS_EN)[i];
export function shoutOf(code, keys = DEFAULT_KEYS) {
  for (let i = 1; i < SHOUTS.length; i++) if (has(keys, `shout${i}`, code)) return i;
  return 0;
}
