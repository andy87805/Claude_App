// 按鍵 → 移動方向。用 KeyboardEvent.code（實體按鍵位置），不受注音輸入法、大寫鎖定、鍵盤配置影響
const FORWARD = ['KeyW', 'ArrowUp'], BACK = ['KeyS', 'ArrowDown'], RIGHT = ['KeyD', 'ArrowRight'], LEFT = ['KeyA', 'ArrowLeft'];

export function moveAxes(codes) {
  const on = (list) => (list.some((c) => codes.has(c)) ? 1 : 0);
  return { forward: on(FORWARD) - on(BACK), right: on(RIGHT) - on(LEFT) };
}

export const isSprint = (codes) => codes.has('ShiftLeft') || codes.has('ShiftRight');
