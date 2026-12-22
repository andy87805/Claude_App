// 動態解析度：跑不到 50 fps 就降一點解析度，穩定有餘裕才慢慢升回來
export function createResolutionGovernor({ max, min, window: size = 60 }) {
  let ratio = max, sum = 0, n = 0, calm = 0;
  return {
    /** @returns 需要改變時回傳新的像素比，否則 null */
    update(dt) {
      if (dt <= 0 || dt > 0.2) return null; // 切換分頁或載入造成的長停頓不算
      sum += dt; n++;
      if (n < size) return null;
      const avg = sum / n;
      sum = 0; n = 0;
      let next = ratio;
      if (avg > 1 / 50) { next = Math.max(min, ratio * 0.88); calm = 0; }
      else if (avg < 1 / 57 && ++calm >= 5) { next = Math.min(max, ratio * 1.08); calm = 0; }
      if (Math.abs(next - ratio) < 1e-3) return null;
      ratio = next;
      return ratio;
    },
  };
}
