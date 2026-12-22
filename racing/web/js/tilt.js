// 傾斜手機轉向：把手機當方向盤。以地平線為準，所以不需要校正，也不會越玩越偏。
const RAD = Math.PI / 180, clamp1 = (v) => Math.max(-1, Math.min(1, v));

/** 螢幕像方向盤那樣往右轉了幾度（右正左負）。beta、gamma 來自 deviceorientation，screenAngle 是螢幕旋轉角度 */
export function tiltAngle(beta, gamma, screenAngle) {
  const b = beta * RAD, g = gamma * RAD, a = screenAngle * RAD;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b); // 「上」在手機座標裡的方向
  return Math.asin(clamp1(uy * Math.sin(a) - ux * Math.cos(a))) / RAD;
}

const DEAD = 1.5, FULL = 30;
/** 角度 → 轉向 −1..1：1.5 度內不轉，30 ÷ sens 度打滿 */
export function tiltSteer(deg, sens = 1) {
  const d = Math.abs(deg);
  return d <= DEAD ? 0 : Math.sign(deg) * Math.min(1, (d - DEAD) / (FULL / sens - DEAD));
}

const SILENT = 1000, SMOOTH = 60;

/**
 * 手機的方向感應器。state：
 * off 沒啟用、waiting 詢問權限或等第一筆資料、on 使用中、denied 玩家拒絕、silent 讀不到資料（沒有感應器，或這個環境不給用）
 */
export class TiltSensor {
  constructor({ win = globalThis, now = () => win.performance.now() } = {}) {
    this.win = win; this.now = now;
    this.state = 'off'; this.sens = 1; this.onChange = null;
    this.from = 0; this.target = null; // 平滑：從 from 走向最新的角度 target，起點時間是 at
    this.last = 0; this.at = 0;
    this.perms = this.platform(); // 先準備好（不會跳出詢問），點選時才不用等
    this.onOrient = (e) => {
      if (e.beta === null || e.gamma === null || e.beta === undefined || e.gamma === undefined) return;
      const t = this.now(), o = this.win.screen && this.win.screen.orientation;
      const deg = tiltAngle(e.beta, e.gamma, (o ? o.angle : this.win.orientation) || 0);
      this.from = this.target === null ? deg : this.deg;
      this.target = deg;
      this.last = this.at = t;
      if (this.state === 'waiting' || this.state === 'silent') this.set('on');
    };
    // 手機拿穩不動時，有些瀏覽器不再送方向，但加速度會一直送：用來分辨「沒動」和「斷線」
    this.onMotion = (e) => {
      const g = e.accelerationIncludingGravity;
      if (g && typeof g.x === 'number') this.last = this.now();
    };
  }

  /** 平滑後的角度，只看經過的時間：手機拿穩、沒有新事件時也會走到目標 */
  get deg() { return this.target + (this.from - this.target) * Math.exp(-(this.now() - this.at) / SMOOTH); }

  get steer() { return this.state === 'on' ? tiltSteer(this.deg, this.sens) : 0; }

  set(state) {
    if (state === this.state) return;
    this.state = state;
    if (state !== 'on') this.target = null;
    if (this.settle && state !== 'waiting') { this.win.clearTimeout(this.timer); this.settle(state); this.settle = this.starting = null; }
    if (this.onChange) this.onChange(state);
  }

  /** claude.ai 的權限功能；不在 claude.ai 或不能用時是 null */
  async platform() {
    try { const c = this.win.claude; return c && c.use ? await c.use('permissions') : null; } catch { return null; }
  }

  /** 啟動感應器。必須在點按的當下呼叫（iOS 規定）。回傳最後的狀態：on、denied、silent */
  start() {
    if (this.state === 'on') return Promise.resolve('on');
    if (this.starting) return this.starting;
    const run = this.run = {};
    this.starting = new Promise((resolve) => { this.settle = resolve; });
    const promise = this.starting;
    // iOS：兩種事件都要問，而且要在任何等待之前（失敗 = 這個環境不給用，當作讀不到）
    const asks = ['DeviceMotionEvent', 'DeviceOrientationEvent'].map((n) => {
      const E = this.win[n];
      try { return E && E.requestPermission ? Promise.resolve(E.requestPermission()).catch(() => 'error') : null; } catch { return 'error'; }
    });
    this.set('waiting');
    this.ask(asks).then((denied) => {
      if (this.run !== run || this.state !== 'waiting') return;
      if (denied) { this.set('denied'); return; }
      this.win.addEventListener('deviceorientation', this.onOrient);
      this.win.addEventListener('devicemotion', this.onMotion);
      this.timer = this.win.setTimeout(() => { if (this.run === run && this.state === 'waiting') this.set('silent'); }, SILENT);
    });
    return promise;
  }

  /** 問完所有權限；回傳有沒有被拒絕 */
  async ask(asks) {
    // 準備 claude.ai 的權限最多等 1 秒；詢問視窗出現之後就等玩家回答，不逾時
    const perms = await Promise.race([this.perms, new Promise((r) => this.win.setTimeout(() => r(null), SILENT))]);
    if (perms) {
      try { await perms.request(['motion']); if (await perms.state('motion') === 'denied') return true; } catch { /* 改看瀏覽器自己的權限 */ }
    }
    return (await Promise.all(asks)).includes('denied');
  }

  stop() {
    this.run = null;
    this.win.removeEventListener('deviceorientation', this.onOrient);
    this.win.removeEventListener('devicemotion', this.onMotion);
    this.set('off');
  }

  /** 每個畫面呼叫。active：正在開車；暫停或切到別的 App 時沒有資料是正常的 */
  tick(active) {
    if (!active) this.last = this.now();
    else if (this.state === 'on' && this.now() - this.last > SILENT) this.set('silent');
  }
}
