// 左上角的流暢度顯示：每秒張數、這段時間最慢的一格、實際畫的解析度、用哪張顯示卡
import { h } from './dom.js';

export function createFps(root, canvas, gpu = '') {
  const el = h('div', 'fps');
  root.append(el);
  const card = gpu.match(/ANGLE \([^,]*, ([^(,]+(?:\(TM\)[^(,]*)?)/)?.[1].trim() ?? gpu;
  let sum = 0, n = 0, worst = 0;
  return {
    /** @param dt 真實經過的秒數 */
    update(dt, on) {
      el.hidden = !on;
      if (!on) { sum = n = worst = 0; return; }
      sum += dt; n++; worst = Math.max(worst, dt);
      if (sum < 0.5) return;
      el.textContent = `${Math.round(n / sum)} FPS · ${Math.round(worst * 1000)} ms · ${canvas.width}×${canvas.height}${card && ` · ${card}`}`;
      sum = n = worst = 0;
    },
  };
}
