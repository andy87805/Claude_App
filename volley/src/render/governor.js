// 動態解析度：連續兩次跑不到 50 fps 才降解析度（換解析度本身會頓一下，偶爾慢一次不要動），穩定有餘裕才慢慢升回來
export function createResolutionGovernor({ max, min, window: size = 60 }) {
  let ratio = max, sum = 0, n = 0, calm = 0, slow = 0;
  return {
    /** @returns 需要改變時回傳新的像素比，否則 null */
    update(dt) {
      if (dt <= 0 || dt > 0.2) return null; // 切換分頁或載入造成的長停頓不算
      sum += dt; n++;
      if (n < size) return null;
      const avg = sum / n;
      sum = 0; n = 0;
      let next = ratio;
      if (avg > 1 / 50) { calm = 0; if (++slow >= 2) { next = Math.max(min, ratio * (avg > 1 / 32 ? 0.7 : 0.88)); slow = 0; } }
      else slow = 0;
      if (avg < 1 / 57 && ++calm >= 5) { next = Math.min(max, ratio * 1.08); calm = 0; }
      if (Math.abs(next - ratio) < 1e-3) return null;
      ratio = next;
      return ratio;
    },
  };
}
