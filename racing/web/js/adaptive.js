// 自動解析度：跑不到 60 fps 時分級降低繪圖解析度，順了再慢慢升回來。純邏輯，不碰畫面，可以在 Node 測試。
export const SCALES = [1, 0.86, 0.74, 0.62];
const SLOW = 19.5, FAST = 17.6; // 一秒平均的單格毫秒數：慢於 51 fps 就降、快於 57 fps 才考慮升

export class AdaptiveScale {
  constructor() { this.level = 0; this.wait = 10; this.reset(); }

  get scale() { return SCALES[this.level]; }
  /** 已經在最低一級還是太慢 */
  get floor() { return this.level === SCALES.length - 1 && this.slow >= 5; }

  reset() { this.sum = this.n = this.slow = this.good = 0; }

  /** 每格呼叫一次；回傳 true 表示解析度變了 */
  frame(ms) {
    if (ms > 100) return false; // 載入、切換分頁
    this.sum += ms; this.n++;
    if (this.sum < 1000) return false;
    const avg = this.sum / this.n;
    this.sum = this.n = 0;
    if (avg > SLOW) {
      this.good = 0;
      if (++this.slow < 2 || this.level === SCALES.length - 1) return false;
      if (this.raised) this.wait = Math.min(this.wait * 3, 600); // 剛升上來又掉下去：下次等久一點再試
      this.level++; this.raised = false; this.slow = 0;
      return true;
    }
    this.slow = 0;
    if (avg < FAST && this.level > 0 && ++this.good >= this.wait) { this.level--; this.raised = true; this.good = 0; return true; }
    return false;
  }
}
