// 按鍵 → 操作。用 KeyboardEvent.code（實體按鍵位置），不受注音輸入法、大寫鎖定、鍵盤配置影響
const FORWARD = ['KeyW', 'ArrowUp'], BACK = ['KeyS', 'ArrowDown'], RIGHT = ['KeyD', 'ArrowRight'], LEFT = ['KeyA', 'ArrowLeft'];
const MOVE_KEYS = [...FORWARD, ...BACK, ...RIGHT, ...LEFT];

export function moveAxes(codes) {
  const on = (list) => (list.some((c) => codes.has(c)) ? 1 : 0);
  return { forward: on(FORWARD) - on(BACK), right: on(RIGHT) - on(LEFT) };
}

export const isStrafe = (codes) => codes.has('ShiftLeft') || codes.has('ShiftRight');

/** 衝刺：按住 Ctrl，或連按兩下方向鍵（放開所有方向鍵才停） */
export function createSprint(window = 0.28) {
  let lastKey = null, lastTime = -9, tapped = false;
  return {
    press(code, time) {
      if (!MOVE_KEYS.includes(code)) return;
      if (code === lastKey && time - lastTime < window) tapped = true;
      lastKey = code; lastTime = time;
    },
    active(codes) {
      if (!MOVE_KEYS.some((c) => codes.has(c))) tapped = false;
      return tapped || codes.has('ControlLeft') || codes.has('ControlRight');
    },
    reset() { tapped = false; lastKey = null; },
  };
}

/** 快速語音（數字鍵 1–9）。前三個與 6、7 會影響電腦隊友 */
export const SHOUTS = [null, '我來！', '交給你！', '傳給我！', '好球！', '抱歉！', '快球！', '舉高一點！', '小心！', '加油！'];
export const shoutOf = (code) => Number(/^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1] ?? 0);
